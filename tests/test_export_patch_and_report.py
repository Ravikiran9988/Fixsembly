"""Tests for Feature 5: Patch .diff and Markdown Audit Report Exports."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.agents.schemas import ArchitecturePlan, CodeChange, ReviewResult
from backend.core.security import create_access_token, get_password_hash
from backend.database.models import Base, Iteration, Project, Run, User
from backend.database.persistence import upsert_iteration
from backend.database.session import get_db
from backend.execution.workspace import WorkspaceManager
from backend.llm.base import BaseLLMProvider
from backend.main import create_app


@pytest.fixture
def export_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_exports.db"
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
        yield app, db
    finally:
        db.close()
        engine.dispose()


class _RejectedUsageProvider(BaseLLMProvider):
    def __init__(self) -> None:
        self.last_usage: dict = {}

    @property
    def provider_name(self) -> str:
        return "mock-export"

    @property
    def model_name(self) -> str:
        return "mock-export-v1"

    def is_available(self) -> tuple[bool, str]:
        return True, "ok"

    def generate(self, prompt: str, system_prompt: str | None = None, **kwargs) -> str:
        return "{}"

    def generate_structured(self, schema, prompt: str = "", system_prompt: str | None = None, **kwargs):
        if schema == ArchitecturePlan:
            self.last_usage = {"prompt_tokens": 300, "completion_tokens": 50, "total_tokens": 350}
            return ArchitecturePlan(
                summary="Fix subtraction operator while keeping signature intact",
                relevant_files=["calculator.py"],
                suspected_issues=["Wrong arithmetic sign"],
                test_strategy="Run pytest",
            )
        if schema == CodeChange:
            self.last_usage = {"prompt_tokens": 450, "completion_tokens": 90, "total_tokens": 540}
            return CodeChange(
                file_path="calculator.py",
                change_type="write",
                explanation="Changed + to - in subtract",
                root_cause="Wrong operator",
                patch="def subtract(a, b):\n    return a - b\n",
                confidence=0.95,
            )
        self.last_usage = {"prompt_tokens": 250, "completion_tokens": 45, "total_tokens": 295}
        return ReviewResult(
            approved=False,
            root_cause_fixed=True,
            regression_risk="medium",
            issues=["Missing docstring on subtract()"],
            reasoning="Tests pass but style policy requests docstring.",
            recommendation="Add concise docstring and retry.",
        )


def _make_buggy_calc_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("calculator.py", "def subtract(a, b):\n    return a + b\n")
        zf.writestr(
            "test_calculator.py",
            "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        )
    return buf.getvalue()


def test_patch_and_report_export_work_on_reviewer_rejected_run_where_zip_is_blocked(
    export_app_and_db,
    tmp_path: Path,
):
    """Non-passing terminal runs still export unified .diff patch and structured .md report."""
    app, _ = export_app_and_db
    client = TestClient(app)
    guest_headers = {"X-Guest-Session-ID": "guest-export-1", "X-Guest-Name": "Exporter"}

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=_RejectedUsageProvider()):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc_repo.zip", _make_buggy_calc_zip(), "application/zip")},
            headers=guest_headers,
        )
        cr = client.post(
            "/api/runs",
            json={
                "project_id": up.json()["project_id"],
                "max_iterations": 1,
                "custom_instructions": "Preserve public signature subtract(a, b)",
            },
            headers=guest_headers,
        )
        run_id = cr.json()["run_id"]
        assert client.post(f"/api/runs/{run_id}/repair", headers=guest_headers).status_code == 202

        # ZIP remains blocked for non-passing runs
        assert client.get(f"/api/runs/{run_id}/download", headers=guest_headers).status_code == 409

        short_id = f"RUN-{run_id[:8].upper()}"
        patch_resp = client.get(f"/api/runs/{short_id}/patch", headers=guest_headers)
        assert patch_resp.status_code == 200
        assert "text/x-diff" in patch_resp.headers["content-type"] or "text/plain" in patch_resp.headers["content-type"]
        assert ".diff" in patch_resp.headers.get("content-disposition", "")
        assert "-    return a + b" in patch_resp.text
        assert "+    return a - b" in patch_resp.text

        report_resp = client.get(f"/api/runs/{short_id}/report", headers=guest_headers)
        assert report_resp.status_code == 200
        assert "text/markdown" in report_resp.headers["content-type"]
        assert ".md" in report_resp.headers.get("content-disposition", "")
        md = report_resp.text
        assert "calc_repo" in md
        assert "reviewer_rejected" in md
        assert "Preserve public signature subtract(a, b)" in md
        assert "Fix subtraction operator while keeping signature intact" in md
        assert "Tests pass but style policy requests docstring." in md
        assert "Missing docstring on subtract()" in md
        assert "1,185" in md or "1185" in md


def test_export_enforces_ownership_active_guard_and_no_patch_404(
    export_app_and_db,
    tmp_path: Path,
):
    """Exports deny unauthorized users (403), active runs (409), and missing diffs (404 for patch only)."""
    app, db = export_app_and_db
    client = TestClient(app)

    user = User(email="export_owner@fix.dev", hashed_password=get_password_hash("Pass123!"), name="Owner")
    db.add(user)
    db.commit()
    token = create_access_token({"sub": user.id})
    user_headers = {"Authorization": f"Bearer {token}"}

    wm = WorkspaceManager.create(base_dir=tmp_path)
    proj = Project(
        user_id=user.id,
        name="clean-proj",
        original_filename="clean.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=20,
    )
    db.add(proj)
    db.flush()

    active_run = Run(user_id=user.id, project_id=proj.id, status="running", max_iterations=3, current_iteration=1)
    healthy_run = Run(
        user_id=user.id,
        project_id=proj.id,
        status="already_passing",
        max_iterations=3,
        current_iteration=1,
        final_summary="All tests pass cleanly.",
    )
    db.add_all([active_run, healthy_run])
    db.commit()

    upsert_iteration(
        db=db,
        run_id=healthy_run.id,
        iteration_number=1,
        test_results={"passed": 2, "failed": 0, "exit_code": 0, "stdout": "2 passed"},
        tests_passed=2,
        tests_failed=0,
        approved=True,
    )

    # Cross-user / anonymous access rejected cleanly
    assert client.get(f"/api/runs/{healthy_run.id}/patch").status_code == 403
    assert client.get(f"/api/runs/{healthy_run.id}/report").status_code == 403
    assert client.get(
        f"/api/runs/{healthy_run.id}/report",
        headers={"X-Guest-Session-ID": "other-guest"},
    ).status_code == 403

    # Active run cannot be exported mid-flight
    assert client.get(f"/api/runs/{active_run.id}/patch", headers=user_headers).status_code == 409
    assert client.get(f"/api/runs/{active_run.id}/report", headers=user_headers).status_code == 409

    # Terminal run with zero patches -> 404 on /patch, 200 on /report
    assert client.get(f"/api/runs/{healthy_run.id}/patch", headers=user_headers).status_code == 404
    rep = client.get(f"/api/runs/{healthy_run.id}/report", headers=user_headers)
    assert rep.status_code == 200
    assert "already_passing" in rep.text


def test_patch_export_falls_back_to_patch_text_without_git_diff(export_app_and_db, tmp_path: Path):
    """Legacy iteration code_changes with change_type='patch' still export cleanly without git_diff."""
    app, db = export_app_and_db
    client = TestClient(app)

    wm = WorkspaceManager.create(base_dir=tmp_path)
    proj = Project(
        name="legacy-patch",
        original_filename="legacy.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=20,
    )
    db.add(proj)
    db.flush()

    run = Run(project_id=proj.id, status="failed", max_iterations=1, current_iteration=1)
    db.add(run)
    db.commit()

    unified = "--- a/mod.py\n+++ b/mod.py\n@@ -1 +1 @@\n-x = 1\n+x = 2\n"
    upsert_iteration(
        db=db,
        run_id=run.id,
        iteration_number=1,
        code_changes=[
            {
                "file_path": "mod.py",
                "change_type": "patch",
                "explanation": "Updated x",
                "root_cause": "Wrong constant",
                "patch": unified,
            }
        ],
    )

    resp = client.get(f"/api/runs/{run.id}/patch")
    assert resp.status_code == 200
    assert "-x = 1" in resp.text
    assert "+x = 2" in resp.text
