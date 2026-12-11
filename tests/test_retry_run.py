"""Tests for Feature 4: Retry / Re-Run from Studio & History."""

from __future__ import annotations

import io
import os
import shutil
import stat
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.agents.schemas import ArchitecturePlan, CodeChange, ReviewResult
from backend.core.security import create_access_token, get_password_hash
from backend.database.models import Base, Project, Run, User
from backend.database.session import get_db
from backend.llm.mock import MockLLMProvider
from backend.main import create_app


@pytest.fixture
def retry_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_retry.db"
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


def test_retry_creates_isolated_workspace_with_overrides_and_preserves_original_run(
    retry_app_and_db,
    tmp_path: Path,
):
    """Retrying a failed/cancelled run clones a clean baseline workspace with optional overrides."""
    app, db = retry_app_and_db
    client = TestClient(app)
    guest_headers = {"X-Guest-Session-ID": "guest-retry-owner", "X-Guest-Name": "Retry User"}

    bad_provider = MockLLMProvider(
        mock_change=CodeChange(
            file_path="calculator.py",
            change_type="write",
            explanation="Still wrong",
            root_cause="Bad math",
            patch="def subtract(a, b):\n    return a + b + 99\n",
            confidence=0.4,
        )
    )
    good_provider = MockLLMProvider()

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
            headers=guest_headers,
        )
        assert up.status_code == 201
        proj1_id = up.json()["project_id"]

        cr = client.post(
            "/api/runs",
            json={"project_id": proj1_id, "max_iterations": 1, "custom_instructions": "Old hint"},
            headers=guest_headers,
        )
        assert cr.status_code == 201
        run1_id = cr.json()["run_id"]

        with patch("backend.api.runs.get_llm_provider", return_value=bad_provider):
            assert client.post(f"/api/runs/{run1_id}/repair", headers=guest_headers).status_code == 202

        r1_res = client.get(f"/api/runs/{run1_id}/results", headers=guest_headers).json()
        assert r1_res["status"] == "failed"

        # Dirty Run 1's workspace still has + 99; Run 2 must reset cleanly from original archive
        with patch("backend.api.runs.get_llm_provider", return_value=good_provider):
            retry_resp = client.post(
                f"/api/runs/{run1_id}/retry",
                json={"max_iterations": 3, "custom_instructions": "Use clean minus operator"},
                headers=guest_headers,
            )

        assert retry_resp.status_code == 201
        rdata = retry_resp.json()
        run2_id = rdata["run_id"]
        assert run2_id != run1_id
        assert rdata["project_id"] != proj1_id
        assert rdata["max_iterations"] == 3
        assert rdata["custom_instructions"] == "Use clean minus operator"

        r2_res = client.get(f"/api/runs/{run2_id}/results", headers=guest_headers).json()
        assert r2_res["status"] == "passed"
        assert r2_res["iterations"][0]["tests_failed"] == 0

        # Original run stays untouched
        db.expire_all()
        run1_db = db.get(Run, run1_id)
        assert run1_db.status == "failed"
        assert run1_db.custom_instructions == "Old hint"
        assert run1_db.max_iterations == 1

        dl = client.get(f"/api/runs/{run2_id}/download", headers=guest_headers)
        assert dl.status_code == 200
        with zipfile.ZipFile(io.BytesIO(dl.content)) as zf:
            assert "return a - b" in zf.read("calculator.py").decode("utf-8")


def test_retry_rehydrates_from_archive_when_original_workspace_deleted(
    retry_app_and_db,
    tmp_path: Path,
):
    """If the original run workspace folder was removed, retry still succeeds via Project.archive_data."""
    app, db = retry_app_and_db
    client = TestClient(app)

    def _rm_ro(func, p, _exc):
        os.chmod(p, stat.S_IWRITE)
        func(p)

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
        )
        proj1_id = up.json()["project_id"]
        cr = client.post("/api/runs", json={"project_id": proj1_id, "max_iterations": 2})
        run1_id = cr.json()["run_id"]

        client.post(f"/api/runs/{run1_id}/cancel")
        proj1 = db.get(Project, proj1_id)
        shutil.rmtree(proj1.workspace_path, onerror=_rm_ro)

        with patch("backend.api.runs.get_llm_provider", return_value=MockLLMProvider()):
            retry_resp = client.post(f"/api/runs/RUN-{run1_id[:8].upper()}/retry")

        assert retry_resp.status_code == 201
        run2_id = retry_resp.json()["run_id"]
        st = client.get(f"/api/runs/{run2_id}/status").json()
        assert st["status"] == "passed"


def test_retry_enforces_ownership_and_rejects_active_runs(
    retry_app_and_db,
    tmp_path: Path,
):
    """Retry blocks cross-guest / anonymous access with 403 and active runs with 409."""
    app, db = retry_app_and_db
    client = TestClient(app)

    user = User(email="owner_retry@fix.dev", hashed_password=get_password_hash("Pass123!"), name="Owner")
    db.add(user)
    db.commit()
    token = create_access_token({"sub": user.id})
    user_headers = {"Authorization": f"Bearer {token}"}

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_buggy_calc_zip(), "application/zip")},
            headers=user_headers,
        )
        cr = client.post("/api/runs", json={"project_id": up.json()["project_id"]}, headers=user_headers)
        run_id = cr.json()["run_id"]

        # Anonymous / wrong guest blocked
        assert client.post(f"/api/runs/{run_id}/retry").status_code == 403
        assert client.post(
            f"/api/runs/{run_id}/retry",
            headers={"X-Guest-Session-ID": "attacker-guest"},
        ).status_code == 403

        # Active running status returns 409
        r_rec = db.get(Run, run_id)
        r_rec.status = "running"
        db.commit()
        conflict_resp = client.post(f"/api/runs/{run_id}/retry", headers=user_headers)
        assert conflict_resp.status_code == 409
