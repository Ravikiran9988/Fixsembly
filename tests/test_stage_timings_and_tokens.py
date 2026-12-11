"""Tests for Feature 3: Stage Timings & Token Usage Breakdown."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker

from backend.agents.schemas import ArchitecturePlan, CodeChange, ReviewResult
from backend.database.init_db import init_db
from backend.database.models import Base, Iteration, Project, Run
from backend.database.session import get_db
from backend.graph.graph import run_repair_workflow
from backend.llm.base import BaseLLMProvider
from backend.llm.ollama import OllamaLLMProvider
from backend.main import create_app
from backend.tools.git_tools import init_repo


@pytest.fixture
def telemetry_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_telemetry.db"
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


class UsageTrackingLLMProvider(BaseLLMProvider):
    """Deterministic LLM provider emitting per-stage token usage like Groq/OpenAI."""

    def __init__(self) -> None:
        self.last_usage: dict = {}
        self.coder_calls = 0

    @property
    def provider_name(self) -> str:
        return "mock-usage"

    @property
    def model_name(self) -> str:
        return "mock-usage-v1"

    def is_available(self) -> tuple[bool, str]:
        return True, "ok"

    def generate(self, prompt: str, system_prompt: str | None = None, **kwargs) -> str:
        return "{}"

    def generate_structured(self, schema, prompt: str = "", system_prompt: str | None = None, **kwargs):
        if schema == ArchitecturePlan:
            self.last_usage = {"prompt_tokens": 400, "completion_tokens": 80, "total_tokens": 480}
            return ArchitecturePlan(
                summary="Fix operator in subtract()",
                relevant_files=["calculator.py"],
                test_strategy="Run pytest",
            )
        if schema == CodeChange:
            self.coder_calls += 1
            if self.coder_calls == 1 and "malformed_first" in getattr(self, "mode", ""):
                self.last_usage = {"prompt_tokens": 500, "completion_tokens": 100, "total_tokens": 600}
                return CodeChange(
                    file_path="calculator.py",
                    change_type="patch",
                    explanation="Broken patch first",
                    root_cause="Operator error",
                    patch="not a valid diff",
                    confidence=0.5,
                )
            self.last_usage = {"prompt_tokens": 600, "completion_tokens": 150, "total_tokens": 750}
            return CodeChange(
                file_path="calculator.py",
                change_type="write",
                explanation="Changed + to -",
                root_cause="Wrong operator",
                patch="def subtract(a, b):\n    return a - b\n",
                confidence=0.95,
            )
        self.last_usage = {"prompt_tokens": 350, "completion_tokens": 60, "total_tokens": 410}
        return ReviewResult(
            approved=True,
            root_cause_fixed=True,
            regression_risk="low",
            reasoning="Minimal fix verified by pytest.",
            recommendation="Approve",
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


def test_stage_timings_and_token_usage_persisted_and_exposed_in_status_and_results(
    telemetry_app_and_db,
    tmp_path: Path,
):
    """Per-stage timings and LLM token usage persist on Iteration and surface in /status and /results."""
    app, _ = telemetry_app_and_db
    client = TestClient(app)
    provider = UsageTrackingLLMProvider()

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=provider):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        cr = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 3})
        assert cr.status_code == 201
        run_id = cr.json()["run_id"]

        rep = client.post(f"/api/runs/{run_id}/repair")
        assert rep.status_code == 202

        res = client.get(f"/api/runs/{run_id}/results")
        assert res.status_code == 200
        rdata = res.json()
        it0 = rdata["iterations"][0]

        assert it0["stage_timings"] is not None
        for stage_key in ("initial_test", "architect", "coder", "pytest", "reviewer"):
            assert stage_key in it0["stage_timings"]
            assert isinstance(it0["stage_timings"][stage_key], (int, float))
            assert it0["stage_timings"][stage_key] >= 0

        assert it0["token_usage"]["architect"] == {"prompt_tokens": 400, "completion_tokens": 80, "total_tokens": 480}
        assert it0["token_usage"]["coder"] == {"prompt_tokens": 600, "completion_tokens": 150, "total_tokens": 750}
        assert it0["token_usage"]["reviewer"] == {"prompt_tokens": 350, "completion_tokens": 60, "total_tokens": 410}
        assert it0["token_usage"]["total"] == {"prompt_tokens": 1350, "completion_tokens": 290, "total_tokens": 1640}
        assert rdata["token_usage"] == {"prompt_tokens": 1350, "completion_tokens": 290, "total_tokens": 1640}

        st = client.get(f"/api/runs/{run_id}/status")
        assert st.status_code == 200
        sdata = st.json()
        assert sdata["token_usage"] == {"prompt_tokens": 1350, "completion_tokens": 290, "total_tokens": 1640}

        node_map = {n["node"]: n for n in sdata["pipeline_nodes"]}
        for node_key in ("initial_test", "architect", "coder", "test", "reviewer"):
            assert node_map[node_key]["duration_seconds"] is not None
            assert node_map[node_key]["duration_seconds"] >= 0
        assert node_map["architect"]["token_usage"]["total_tokens"] == 480
        assert node_map["coder"]["token_usage"]["total_tokens"] == 750
        assert node_map["reviewer"]["token_usage"]["total_tokens"] == 410


def test_coder_recovery_accumulates_usage_and_handles_providers_without_usage(
    telemetry_app_and_db,
    tmp_path: Path,
):
    """Coder recovery accumulates token counts across retries; MagicMock without last_usage never crashes."""
    from backend.execution.workspace import WorkspaceManager

    _, db = telemetry_app_and_db

    # 1. Accumulation across patch recovery inside CoderAgent
    wm1 = WorkspaceManager.create(base_dir=tmp_path)
    pdir1 = wm1.get_project_path()
    (pdir1 / "calculator.py").write_text("def subtract(a, b):\n    return a + b\n", encoding="utf-8")
    (pdir1 / "test_calculator.py").write_text(
        "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        encoding="utf-8",
    )
    init_repo(pdir1)
    proj1 = Project(name="p1", original_filename="p1.zip", workspace_path=str(wm1.get_workspace_path()), file_count=2, size_bytes=20)
    db.add(proj1)
    db.flush()
    run1 = Run(project_id=proj1.id, status="running", max_iterations=3, current_iteration=1)
    db.add(run1)
    db.commit()

    provider = UsageTrackingLLMProvider()
    provider.mode = "malformed_first"
    final_state = run_repair_workflow(
        run_id=run1.id,
        workspace_id=wm1.workspace_id,
        project_path=str(pdir1),
        llm_provider=provider,
        db=db,
        max_iterations=3,
    )
    assert final_state["status"] == "passed"
    it1 = db.query(Iteration).filter(Iteration.run_id == run1.id, Iteration.iteration_number == 1).first()
    assert it1.token_usage["coder"] == {"prompt_tokens": 1100, "completion_tokens": 250, "total_tokens": 1350}

    # 2. MagicMock(spec=BaseLLMProvider) with no last_usage attribute
    wm2 = WorkspaceManager.create(base_dir=tmp_path)
    pdir2 = wm2.get_project_path()
    (pdir2 / "calculator.py").write_text("def subtract(a, b):\n    return a + b\n", encoding="utf-8")
    (pdir2 / "test_calculator.py").write_text(
        "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        encoding="utf-8",
    )
    init_repo(pdir2)
    proj2 = Project(name="p2", original_filename="p2.zip", workspace_path=str(wm2.get_workspace_path()), file_count=2, size_bytes=20)
    db.add(proj2)
    db.flush()
    run2 = Run(project_id=proj2.id, status="running", max_iterations=3, current_iteration=1)
    db.add(run2)
    db.commit()

    mock_llm = MagicMock(spec=BaseLLMProvider)
    mock_llm.generate_structured.side_effect = [
        ArchitecturePlan(summary="Fix", relevant_files=["calculator.py"], test_strategy="pytest"),
        CodeChange(file_path="calculator.py", change_type="write", explanation="Fix", root_cause="Bug", patch="def subtract(a, b):\n    return a - b\n"),
        ReviewResult(approved=True, root_cause_fixed=True, regression_risk="low", reasoning="OK", recommendation="OK"),
    ]
    final_state2 = run_repair_workflow(
        run_id=run2.id,
        workspace_id=wm2.workspace_id,
        project_path=str(pdir2),
        llm_provider=mock_llm,
        db=db,
        max_iterations=3,
    )
    assert final_state2["status"] == "passed"


def test_ollama_provider_captures_token_usage():
    """OllamaLLMProvider populates last_usage from prompt_eval_count and eval_count."""
    provider = OllamaLLMProvider(base_url="http://localhost:11434", model="qwen2.5-coder:7b")
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "response": '{"summary": "Fix", "project_type": "library", "relevant_files": ["a.py"], "suspected_issues": [], "dependencies": [], "test_strategy": "pytest", "confidence": 0.9}',
        "prompt_eval_count": 320,
        "eval_count": 64,
    }
    with patch("requests.post", return_value=mock_resp):
        plan = provider.generate_structured(ArchitecturePlan, "Analyze")
    assert plan.summary == "Fix"
    assert provider.last_usage == {"prompt_tokens": 320, "completion_tokens": 64, "total_tokens": 384}


def test_init_db_adds_iteration_timing_and_token_columns_on_legacy_db(tmp_path: Path):
    """Legacy iterations tables get stage_timings and token_usage added safely by init_db."""
    db_file = tmp_path / "legacy_iter.db"
    legacy_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    with legacy_engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE iterations (id VARCHAR PRIMARY KEY, run_id VARCHAR NOT NULL, iteration_number INTEGER NOT NULL)"
            )
        )

    with patch("backend.database.init_db.engine", legacy_engine):
        init_db()

    cols = [c["name"] for c in inspect(legacy_engine).get_columns("iterations")]
    legacy_engine.dispose()
    assert "stage_timings" in cols
    assert "token_usage" in cols
