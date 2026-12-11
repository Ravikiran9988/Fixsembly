"""Tests for Feature 2: Custom Repair Instructions & Constraints end-to-end."""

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
from backend.database.models import Base, Run
from backend.database.session import get_db
from backend.llm.base import BaseLLMProvider
from backend.main import create_app


@pytest.fixture
def custom_instr_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_custom_instr.db"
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


def _make_buggy_calc_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("calculator.py", "def subtract(a, b):\n    return a + b\n")
        zf.writestr(
            "test_calculator.py",
            "from calculator import subtract\n\ndef test_subtract():\n    assert subtract(5, 3) == 2\n",
        )
    return buf.getvalue()


def test_create_run_custom_instructions_backward_compatible_and_validation(
    custom_instr_app_and_db,
    tmp_path: Path,
):
    """Omitting or blank custom_instructions preserves None; oversized strings fail validation."""
    app, db = custom_instr_app_and_db
    client = TestClient(app)

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        # Existing client omits custom_instructions
        r1 = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 3})
        assert r1.status_code == 201
        assert r1.json().get("custom_instructions") is None
        assert db.get(Run, r1.json()["run_id"]).custom_instructions is None

        # Blank whitespace normalizes to None
        r2 = client.post(
            "/api/runs",
            json={"project_id": project_id, "max_iterations": 3, "custom_instructions": "   \n  "},
        )
        assert r2.status_code == 201
        assert r2.json().get("custom_instructions") is None
        assert db.get(Run, r2.json()["run_id"]).custom_instructions is None

        # Overly long custom instructions (> 2000 chars) rejected cleanly
        r3 = client.post(
            "/api/runs",
            json={"project_id": project_id, "custom_instructions": "x" * 2001},
        )
        assert r3.status_code == 422


def test_custom_instructions_propagate_through_launch_to_all_three_agents(
    custom_instr_app_and_db,
    tmp_path: Path,
):
    """Custom instructions flow POST /runs -> POST /repair -> LangGraph -> Architect, Coder, Reviewer."""
    app, _ = custom_instr_app_and_db
    client = TestClient(app)
    captured_prompts: dict[str, str] = {}

    def fake_structured(schema, prompt="", **kwargs):
        schema_name = getattr(schema, "__name__", "")
        captured_prompts[schema_name] = prompt
        if schema == ArchitecturePlan:
            return ArchitecturePlan(
                summary="Fix operator in subtract()",
                relevant_files=["calculator.py"],
                test_strategy="Run pytest",
            )
        if schema == CodeChange:
            return CodeChange(
                file_path="calculator.py",
                change_type="write",
                explanation="Changed + to -",
                root_cause="Wrong operator",
                patch="def subtract(a, b):\n    return a - b\n",
                confidence=0.95,
            )
        return ReviewResult(
            approved=True,
            root_cause_fixed=True,
            regression_risk="low",
            reasoning="Matches user constraints cleanly.",
            recommendation="Approve",
        )

    mock_llm = MagicMock(spec=BaseLLMProvider)
    mock_llm.generate_structured.side_effect = fake_structured

    constraint = "Keep function signature subtract(a, b) unchanged and avoid extra imports."

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=mock_llm):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
        )
        project_id = up.json()["project_id"]

        cr = client.post(
            "/api/runs",
            json={
                "project_id": project_id,
                "max_iterations": 3,
                "custom_instructions": f"  {constraint}  ",
            },
        )
        assert cr.status_code == 201
        assert cr.json()["custom_instructions"] == constraint
        run_id = cr.json()["run_id"]

        rep = client.post(f"/api/runs/{run_id}/repair")
        assert rep.status_code == 202

        st = client.get(f"/api/runs/{run_id}/status")
        assert st.status_code == 200
        assert st.json()["status"] == "passed"
        assert st.json()["custom_instructions"] == constraint

    assert constraint in captured_prompts.get("ArchitecturePlan", "")
    assert constraint in captured_prompts.get("CodeChange", "")
    assert constraint in captured_prompts.get("ReviewResult", "")


def test_empty_custom_instructions_do_not_inject_hint_section_into_prompts(
    custom_instr_app_and_db,
    tmp_path: Path,
):
    """When no custom instructions are given, prompts must remain clean without empty hint headers."""
    app, _ = custom_instr_app_and_db
    client = TestClient(app)
    captured_prompts: dict[str, str] = {}

    def fake_structured(schema, prompt="", **kwargs):
        schema_name = getattr(schema, "__name__", "")
        captured_prompts[schema_name] = prompt
        if schema == ArchitecturePlan:
            return ArchitecturePlan(summary="Fix op", relevant_files=["calculator.py"], test_strategy="pytest")
        if schema == CodeChange:
            return CodeChange(
                file_path="calculator.py",
                change_type="write",
                explanation="Fixed op",
                root_cause="Bug",
                patch="def subtract(a, b):\n    return a - b\n",
                confidence=0.9,
            )
        return ReviewResult(approved=True, root_cause_fixed=True, regression_risk="low", reasoning="OK", recommendation="OK")

    mock_llm = MagicMock(spec=BaseLLMProvider)
    mock_llm.generate_structured.side_effect = fake_structured

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.get_llm_provider", return_value=mock_llm):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
        )
        cr = client.post("/api/runs", json={"project_id": up.json()["project_id"]})
        run_id = cr.json()["run_id"]
        assert client.post(f"/api/runs/{run_id}/repair").status_code == 202

    for key in ("ArchitecturePlan", "CodeChange", "ReviewResult"):
        assert key in captured_prompts
        assert "[USER REPAIR HINTS" not in captured_prompts[key]
        assert "[USER INSTRUCTIONS]" not in captured_prompts[key]


def test_init_db_adds_custom_instructions_column_to_legacy_runs_table(tmp_path: Path):
    """Legacy SQLite databases lacking runs.custom_instructions migrate cleanly via init_db."""
    db_file = tmp_path / "legacy.db"
    legacy_engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    with legacy_engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE runs (id VARCHAR PRIMARY KEY, project_id VARCHAR NOT NULL, status VARCHAR(50))"
            )
        )

    with patch("backend.database.init_db.engine", legacy_engine):
        init_db()

    cols = [c["name"] for c in inspect(legacy_engine).get_columns("runs")]
    legacy_engine.dispose()
    assert "custom_instructions" in cols
