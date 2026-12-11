"""Regression tests for Fixsembly end-to-end workflow integrity.

Covers:
1. Default guest isolation away from JWT-authenticated users' runs.
2. Short RUN-XXXXXXXX ID resolution in ZIP download endpoint.
3. WorkspaceManager.from_project_path with single-top-level-folder ZIPs.
4. Cross-session cancellation visibility with expire_on_commit=False.
5. start_repair_loop clearing baseline finished_at & marking initial_test completed.
6. Persisting unified git_diff in Iteration.code_changes without duplicate node events.
"""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.agents.schemas import ArchitecturePlan, CodeChange, ReviewResult
from backend.core.security import create_access_token, get_password_hash
from backend.database.models import Base, Event, Iteration, Project, Run, User
from backend.database.session import get_db
from backend.execution.workspace import WorkspaceManager
from backend.graph.graph import run_repair_workflow
from backend.graph.nodes import _is_run_cancelled
from backend.llm.base import BaseLLMProvider
from backend.llm.mock import MockLLMProvider
from backend.main import create_app
from backend.tools.filesystem import read_file
from backend.tools.git_tools import init_repo


@pytest.fixture
def isolated_app_and_db(tmp_path: Path):
    db_path = tmp_path / "regression_workflow.db"
    engine = create_engine(
        f"sqlite:///{db_path}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
        bind=engine,
    )

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    app.state.db_session_factory = TestingSessionLocal

    db = TestingSessionLocal()
    try:
        yield app, db, TestingSessionLocal
    finally:
        db.close()
        engine.dispose()


def test_default_guest_cannot_access_authenticated_user_runs(isolated_app_and_db, tmp_path: Path):
    """Headerless default-guest requests must not leak or access JWT user runs."""
    app, db, _ = isolated_app_and_db
    client = TestClient(app)

    wm = WorkspaceManager.create(base_dir=tmp_path)
    pdir = wm.get_project_path()
    (pdir / "app.py").write_text("def ok(): return True\n", encoding="utf-8")

    user = User(
        email="owner@fixsembly.dev",
        hashed_password=get_password_hash("Secret123!"),
        name="Owner",
    )
    db.add(user)
    db.flush()

    proj = Project(
        user_id=user.id,
        guest_id=None,
        name="private-repo",
        original_filename="private.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=50,
    )
    db.add(proj)
    db.flush()

    run = Run(
        user_id=user.id,
        guest_id=None,
        project_id=proj.id,
        status="passed",
        max_iterations=3,
        current_iteration=1,
    )
    db.add(run)
    db.commit()

    # Headerless requests (no Authorization, no X-Guest-Session-ID -> default-guest-session)
    list_resp = client.get("/api/runs")
    assert list_resp.status_code == 200
    assert all(r["run_id"] != run.id for r in list_resp.json())

    status_resp = client.get(f"/api/runs/{run.id}/status")
    assert status_resp.status_code == 403

    detail_resp = client.get(f"/api/runs/{run.id}")
    assert detail_resp.status_code == 403

    dl_resp = client.get(f"/api/runs/{run.id}/download")
    assert dl_resp.status_code == 403

    # Owner with valid JWT token retains full access
    token = create_access_token({"sub": user.id})
    owner_resp = client.get(
        f"/api/runs/{run.id}/status",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert owner_resp.status_code == 200


def test_download_supports_short_run_id(isolated_app_and_db, tmp_path: Path):
    """GET /api/runs/RUN-XXXXXXXX/download must resolve prefixed short IDs like /status."""
    app, db, _ = isolated_app_and_db
    client = TestClient(app)

    wm = WorkspaceManager.create(base_dir=tmp_path)
    pdir = wm.get_project_path()
    (pdir / "calc.py").write_text("def add(a, b): return a + b\n", encoding="utf-8")

    proj = Project(
        name="short-id-dl",
        original_filename="calc.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=40,
    )
    db.add(proj)
    db.flush()

    run = Run(
        project_id=proj.id,
        status="passed",
        max_iterations=3,
        current_iteration=1,
    )
    db.add(run)
    db.commit()

    short_id = f"RUN-{run.id[:8].upper()}"
    with patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        resp = client.get(f"/api/runs/{short_id}/download")
    assert resp.status_code == 200
    assert "application/zip" in resp.headers["content-type"]


def test_workspace_from_project_path_handles_nested_single_root_folder(tmp_path: Path):
    """Single top-level folder ZIPs must resolve back to the run_* workspace and effective root."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("nested_repo/calc.py", "def add(a, b):\n    return a - b\n")
        zf.writestr("nested_repo/test_calc.py", "from calc import add\ndef test_add(): assert add(1, 2) == 3\n")

    wm = WorkspaceManager.create(base_dir=tmp_path)
    effective_root = wm.extract_project(buf.getvalue())
    wm.set_project_root(effective_root)
    assert effective_root.name == "nested_repo"

    reattached = WorkspaceManager.from_project_path(effective_root)
    assert reattached.workspace_id == wm.workspace_id
    assert reattached.get_workspace_path() == wm.get_workspace_path()
    assert reattached.get_project_path() == effective_root.resolve()
    assert read_file(reattached, "calc.py").success is True


def test_is_run_cancelled_sees_external_commit_despite_expire_on_commit_false(isolated_app_and_db, tmp_path: Path):
    """Worker session with expire_on_commit=False must observe external cancel commits."""
    _, bg_db, SessionLocal = isolated_app_and_db

    wm = WorkspaceManager.create(base_dir=tmp_path)
    proj = Project(
        name="cancel-proj",
        original_filename="cancel.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=10,
    )
    bg_db.add(proj)
    bg_db.flush()

    run = Run(
        project_id=proj.id,
        status="running",
        max_iterations=3,
        current_iteration=1,
    )
    bg_db.add(run)
    bg_db.commit()

    # Cache Run(status="running") inside bg_db's identity map
    cached = bg_db.get(Run, run.id)
    assert cached is not None and cached.status == "running"

    # Separate HTTP request session cancels the run
    api_db = SessionLocal()
    try:
        api_run = api_db.get(Run, run.id)
        api_run.status = "cancelled"
        api_db.commit()
    finally:
        api_db.close()

    assert _is_run_cancelled(run.id, bg_db) is True


def test_start_repair_resets_finished_at_and_marks_initial_test_completed(isolated_app_and_db, tmp_path: Path):
    """Starting repair after baseline failure resets stale finished_at and completes baseline stage."""
    app, _, _ = isolated_app_and_db
    client = TestClient(app)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("calc.py", "def add(a, b): return a - b\n")
        zf.writestr("test_calc.py", "from calc import add\ndef test_add(): assert add(2, 3) == 5\n")

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", buf.getvalue(), "application/zip")},
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        cr = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 3})
        assert cr.status_code == 201
        run_id = cr.json()["run_id"]
        assert cr.json()["finished_at"] is not None

        with patch("backend.api.runs.run_repair_workflow") as mock_wf:
            mock_wf.return_value = {"status": "running"}
            # Inspect DB right when start_repair_loop returns (stubbing actual background invocation via BackgroundTasks)
            with patch("fastapi.BackgroundTasks.add_task"):
                rep = client.post(f"/api/runs/{run_id}/repair")
                assert rep.status_code == 202

        st = client.get(f"/api/runs/{run_id}/status")
        assert st.status_code == 200
        sdata = st.json()
        assert sdata["status"] == "running"
        assert sdata["finished_at"] is None
        assert sdata["elapsed_seconds"] >= 0
        init_node = next(n for n in sdata["pipeline_nodes"] if n["node"] == "initial_test")
        assert init_node["status"] == "completed"


def test_coder_persists_git_diff_and_no_duplicate_agent_events(isolated_app_and_db, tmp_path: Path):
    """Iteration code_changes must preserve unified git_diff and avoid duplicate START/COMPLETE events."""
    _, db, _ = isolated_app_and_db
    wm = WorkspaceManager.create(base_dir=tmp_path)
    pdir = wm.get_project_path()
    (pdir / "calc.py").write_text("def add(a, b):\n    return a - b\n", encoding="utf-8")
    (pdir / "test_calc.py").write_text(
        "from calc import add\n\ndef test_add():\n    assert add(2, 3) == 5\n",
        encoding="utf-8",
    )
    init_repo(pdir)

    proj = Project(
        name="diff-test",
        original_filename="diff.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=2,
        size_bytes=80,
    )
    db.add(proj)
    db.flush()

    run = Run(project_id=proj.id, status="running", max_iterations=3, current_iteration=1)
    db.add(run)
    db.commit()

    provider = MockLLMProvider(
        mock_plan=ArchitecturePlan(
            summary="Fix subtraction in add()",
            relevant_files=["calc.py"],
            test_strategy="Run pytest",
        ),
        mock_change=CodeChange(
            file_path="calc.py",
            change_type="write",
            explanation="Changed minus to plus",
            root_cause="Wrong operator",
            patch="def add(a, b):\n    return a + b\n",
            confidence=0.95,
        ),
        mock_review=ReviewResult(
            approved=True,
            root_cause_fixed=True,
            regression_risk="low",
            reasoning="Minimal operator fix passes all tests.",
            recommendation="Approve",
        ),
    )

    final_state = run_repair_workflow(
        run_id=run.id,
        workspace_id=wm.workspace_id,
        project_path=str(pdir),
        llm_provider=provider,
        db=db,
        max_iterations=3,
    )
    assert final_state["status"] == "passed"

    it = db.query(Iteration).filter(Iteration.run_id == run.id, Iteration.iteration_number == 1).first()
    assert it is not None
    assert it.code_changes and isinstance(it.code_changes, list)
    assert "-    return a - b" in it.code_changes[0].get("git_diff", "")
    assert "+    return a + b" in it.code_changes[0].get("git_diff", "")

    event_types = [
        ev.event_type
        for ev in db.query(Event).filter(Event.run_id == run.id).all()
    ]
    for unique_tag in (
        "ARCHITECT_STARTED",
        "ARCHITECT_COMPLETED",
        "CODER_STARTED",
        "CODER_COMPLETED",
        "REVIEWER_STARTED",
        "REVIEWER_COMPLETED",
    ):
        assert event_types.count(unique_tag) == 1, f"Duplicate {unique_tag} in {event_types}"


def test_end_to_end_guest_nested_zip_upload_repair_stream_results_and_download(
    isolated_app_and_db,
    tmp_path: Path,
):
    """Exercise full browser workflow API sequence: named guest -> nested ZIP -> repair -> SSE -> results -> ZIP."""
    app, _, _ = isolated_app_and_db
    client = TestClient(app)

    guest_headers = {
        "X-Guest-Session-ID": "guest-e2e-browser-sim",
        "X-Guest-Name": "Workflow Auditor",
    }

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("sample_calc/calculator.py", "def subtract(a, b):\n    return a + b\n")
        zf.writestr(
            "sample_calc/test_calculator.py",
            "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        )

    mock_provider = MockLLMProvider()

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=mock_provider):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("sample_calc.zip", buf.getvalue(), "application/zip")},
            headers=guest_headers,
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        cr = client.post(
            "/api/runs",
            json={"project_id": project_id, "max_iterations": 3},
            headers=guest_headers,
        )
        assert cr.status_code == 201
        run_id = cr.json()["run_id"]
        assert cr.json()["status"] == "failed"

        rep = client.post(f"/api/runs/{run_id}/repair", headers=guest_headers)
        assert rep.status_code == 202

        # Named guest receives live SSE status + complete events
        sse_resp = client.get(f"/api/runs/{run_id}/stream", headers=guest_headers)
        assert sse_resp.status_code == 200
        assert "text/event-stream" in sse_resp.headers["content-type"]
        assert "event: status" in sse_resp.text
        assert "event: complete" in sse_resp.text

        # Different guest / headerless request is denied (confirms why SSE must send guest headers)
        assert client.get(f"/api/runs/{run_id}/stream").status_code == 403
        assert client.get(f"/api/runs/{run_id}/download").status_code == 403

        res_resp = client.get(f"/api/runs/{run_id}/results", headers=guest_headers)
        assert res_resp.status_code == 200
        res_data = res_resp.json()
        assert res_data["status"] == "passed"
        assert res_data["reviewer_approved"] is True
        it0 = res_data["iterations"][0]
        assert it0["architecture_plan"]["summary"]
        assert "+    return a - b" in it0["code_changes"][0]["git_diff"]
        assert "1 passed" in it0["test_results"]["stdout"]
        assert it0["review_result"]["reasoning"]

        dl_resp = client.get(f"/api/runs/{run_id}/download", headers=guest_headers)
        assert dl_resp.status_code == 200
        assert "application/zip" in dl_resp.headers["content-type"]
        with zipfile.ZipFile(io.BytesIO(dl_resp.content)) as out_zf:
            calc_src = out_zf.read("calculator.py").decode("utf-8")
            assert "return a - b" in calc_src


def test_multi_iteration_results_preserve_distinct_per_iteration_history(
    isolated_app_and_db,
    tmp_path: Path,
):
    """Multi-iteration repair exposes distinct diffs, pytest stdout, and review state per iteration."""
    app, _, _ = isolated_app_and_db
    client = TestClient(app)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("calculator.py", "def subtract(a, b):\n    return a + b\n")
        zf.writestr(
            "test_calculator.py",
            "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        )

    coder_calls = {"n": 0}

    def fake_structured(schema, prompt="", **kwargs):
        if schema == ArchitecturePlan:
            return ArchitecturePlan(
                summary="Fix subtract operator",
                relevant_files=["calculator.py"],
                test_strategy="Run pytest",
            )
        if schema == CodeChange:
            coder_calls["n"] += 1
            if coder_calls["n"] == 1:
                return CodeChange(
                    file_path="calculator.py",
                    change_type="write",
                    explanation="Attempt 1 added offset",
                    root_cause="Wrong operator",
                    patch="def subtract(a, b):\n    return a - b + 1\n",
                    confidence=0.6,
                )
            return CodeChange(
                file_path="calculator.py",
                change_type="write",
                explanation="Attempt 2 exact subtraction",
                root_cause="Removed extra offset",
                patch="def subtract(a, b):\n    return a - b\n",
                confidence=0.98,
            )
        return ReviewResult(
            approved=True,
            root_cause_fixed=True,
            regression_risk="low",
            reasoning="Minimal fix passes test assertions cleanly.",
            recommendation="Approve",
        )

    mock_llm = MagicMock(spec=BaseLLMProvider)
    mock_llm.generate_structured.side_effect = fake_structured

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=mock_llm):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("multi.zip", buf.getvalue(), "application/zip")},
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        cr = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 4})
        assert cr.status_code == 201
        run_id = cr.json()["run_id"]

        rep = client.post(f"/api/runs/{run_id}/repair")
        assert rep.status_code == 202

        res = client.get(f"/api/runs/{run_id}/results")
        assert res.status_code == 200
        data = res.json()
        assert data["status"] == "passed"
        assert len(data["iterations"]) == 2

        it1, it2 = data["iterations"][0], data["iterations"][1]
        assert it1["iteration_number"] == 1
        assert it1["tests_failed"] == 1
        assert it1["architecture_plan"]["summary"] == "Fix subtract operator"
        assert "+    return a - b + 1" in it1["code_changes"][0]["git_diff"]
        assert "1 failed" in it1["test_results"]["stdout"]
        assert it1["review_result"] is None

        assert it2["iteration_number"] == 2
        assert it2["tests_failed"] == 0
        assert it2["tests_passed"] == 1
        assert it2["architecture_plan"] is None
        assert "+    return a - b" in it2["code_changes"][0]["git_diff"]
        assert "1 passed" in it2["test_results"]["stdout"]
        assert it2["review_result"]["approved"] is True


