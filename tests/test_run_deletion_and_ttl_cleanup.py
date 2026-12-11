"""Tests for Feature 7: Run Deletion & Workspace TTL Cleanup."""

from __future__ import annotations

import io
import os
import stat
import time
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.core.security import create_access_token, get_password_hash
from backend.database.models import Base, Event, Iteration, Project, Run, User
from backend.database.session import get_db
from backend.execution.workspace import WorkspaceManager, cleanup_expired_workspaces
from backend.main import create_app


@pytest.fixture
def cleanup_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_cleanup.db"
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


def _make_sample_zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("calc.py", "def add(a, b):\n    return a + b\n")
        zf.writestr("test_calc.py", "from calc import add\n\ndef test_add():\n    assert add(1, 2) == 3\n")
    return buf.getvalue()


def test_delete_run_cascades_db_and_reclaims_workspace_when_unshared(
    cleanup_app_and_db,
    tmp_path: Path,
):
    """Deleting a terminal run removes DB rows (iterations, events, orphan project) and workspace dir."""
    app, db = cleanup_app_and_db
    client = TestClient(app)
    guest_headers = {"X-Guest-Session-ID": "guest-del-1", "X-Guest-Name": "Deleter"}

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("calc.zip", _make_sample_zip(), "application/zip")},
            headers=guest_headers,
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]
        ws_dir = tmp_path / f"run_{up.json()['workspace_id']}"
        assert ws_dir.exists()

        # Simulate an isolated .venv sibling directory created by Feature 6
        (ws_dir / ".venv").mkdir(exist_ok=True)
        (ws_dir / ".venv" / "marker.txt").write_text("venv", encoding="utf-8")

        cr = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 2}, headers=guest_headers)
        assert cr.status_code == 201
        run_id = cr.json()["run_id"]

        assert db.query(Run).filter(Run.id == run_id).count() == 1
        assert db.query(Iteration).filter(Iteration.run_id == run_id).count() == 1
        assert db.query(Event).filter(Event.run_id == run_id).count() >= 1

        del_resp = client.delete(f"/api/runs/{run_id}", headers=guest_headers)
        assert del_resp.status_code == 200
        ddata = del_resp.json()
        assert ddata["deleted"] is True
        assert ddata["workspace_cleaned"] is True
        assert not ws_dir.exists()

        db.expire_all()
        assert db.query(Run).filter(Run.id == run_id).count() == 0
        assert db.query(Iteration).filter(Iteration.run_id == run_id).count() == 0
        assert db.query(Event).filter(Event.run_id == run_id).count() == 0
        assert db.query(Project).filter(Project.id == project_id).count() == 0
        assert client.get(f"/api/runs/{run_id}/status", headers=guest_headers).status_code == 404


def test_delete_run_guards_active_ownership_and_shared_project(
    cleanup_app_and_db,
    tmp_path: Path,
):
    """DELETE enforces 403 ownership, 409 active run block, and preserves shared projects."""
    app, db = cleanup_app_and_db
    client = TestClient(app)

    owner = User(email="del_owner@fix.dev", hashed_password=get_password_hash("Pass123!"), name="Owner")
    other = User(email="del_other@fix.dev", hashed_password=get_password_hash("Pass123!"), name="Other")
    db.add_all([owner, other])
    db.commit()

    owner_headers = {"Authorization": f"Bearer {create_access_token({'sub': owner.id})}"}
    other_headers = {"Authorization": f"Bearer {create_access_token({'sub': other.id})}"}

    wm = WorkspaceManager.create(base_dir=tmp_path)
    (wm.get_project_path() / "mod.py").write_text("x = 1\n", encoding="utf-8")

    proj = Project(
        user_id=owner.id,
        name="shared-proj",
        original_filename="shared.zip",
        workspace_path=str(wm.get_workspace_path()),
        file_count=1,
        size_bytes=16,
    )
    db.add(proj)
    db.flush()

    r_active = Run(user_id=owner.id, project_id=proj.id, status="running", max_iterations=2, current_iteration=1)
    r_done = Run(user_id=owner.id, project_id=proj.id, status="failed", max_iterations=2, current_iteration=1)
    db.add_all([r_active, r_done])
    db.commit()

    with patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)):
        # Unauthorized user blocked
        assert client.delete(f"/api/runs/{r_done.id}", headers=other_headers).status_code == 403
        assert client.delete(
            f"/api/runs/{r_done.id}",
            headers={"X-Guest-Session-ID": "rogue-guest"},
        ).status_code == 403

        # Active run blocked
        assert client.delete(f"/api/runs/{r_active.id}", headers=owner_headers).status_code == 409

        # Deleting r_done preserves project & workspace while r_active still exists
        first_del = client.delete(f"/api/runs/{r_done.id}", headers=owner_headers)
        assert first_del.status_code == 200
        assert first_del.json()["workspace_cleaned"] is False
        assert wm.get_workspace_path().exists()
        assert db.get(Project, proj.id) is not None

        # Mark r_active terminal -> deleting last run reclaims project + workspace
        r_active.status = "cancelled"
        db.commit()

        second_del = client.delete(f"/api/runs/{r_active.id}", headers=owner_headers)
        assert second_del.status_code == 200
        assert second_del.json()["workspace_cleaned"] is True
        assert not wm.get_workspace_path().exists()


def test_cleanup_expired_workspaces_respects_ttl_and_protects_active_runs(
    cleanup_app_and_db,
    tmp_path: Path,
):
    """TTL sweep removes expired terminal/orphan workspaces while sparing active & recent workspaces."""
    _, db = cleanup_app_and_db
    now = datetime.now(timezone.utc)
    old_ts = (now - timedelta(hours=48)).timestamp()

    # 1. Expired terminal workspace with nested read-only git file and .venv
    ws_old_done = WorkspaceManager.create(base_dir=tmp_path)
    ro_file = ws_old_done.get_project_path() / "readonly.txt"
    ro_file.write_text("locked", encoding="utf-8")
    os.chmod(ro_file, stat.S_IREAD)
    (ws_old_done.get_workspace_path() / ".venv").mkdir()
    (ws_old_done.get_workspace_path() / ".venv" / "lib.txt").write_text("x" * 2048, encoding="utf-8")

    # 2. Expired mtime workspace whose run is still active ("running") -> MUST survive
    ws_old_active = WorkspaceManager.create(base_dir=tmp_path)
    (ws_old_active.get_project_path() / "active.py").write_text("pass\n", encoding="utf-8")

    # 3. Fresh workspace -> MUST survive
    ws_fresh = WorkspaceManager.create(base_dir=tmp_path)
    (ws_fresh.get_project_path() / "fresh.py").write_text("pass\n", encoding="utf-8")

    p_done = Project(
        name="old-done",
        original_filename="old.zip",
        workspace_path=str(ws_old_done.get_workspace_path()),
        file_count=1,
        size_bytes=10,
    )
    p_act = Project(
        name="old-active",
        original_filename="act.zip",
        workspace_path=str(ws_old_active.get_workspace_path()),
        file_count=1,
        size_bytes=10,
    )
    db.add_all([p_done, p_act])
    db.flush()

    db.add_all([
        Run(
            project_id=p_done.id,
            status="failed",
            max_iterations=1,
            current_iteration=1,
            created_at=now - timedelta(hours=50),
            finished_at=now - timedelta(hours=48),
        ),
        Run(
            project_id=p_act.id,
            status="running",
            max_iterations=1,
            current_iteration=1,
            created_at=now - timedelta(hours=48),
        ),
    ])
    db.commit()

    # Backdate filesystem mtimes for old workspaces
    for target in (
        ws_old_done.get_project_path(),
        ws_old_done.get_workspace_path(),
        ws_old_active.get_project_path(),
        ws_old_active.get_workspace_path(),
    ):
        os.utime(target, (old_ts, old_ts))

    # ttl_hours <= 0 disables cleanup completely
    disabled = cleanup_expired_workspaces(base_dir=tmp_path, ttl_hours=0, db=db, now=now)
    assert disabled.removed == 0
    assert ws_old_done.get_workspace_path().exists()

    summary = cleanup_expired_workspaces(base_dir=tmp_path, ttl_hours=24.0, db=db, now=now)
    assert summary.removed == 1
    assert summary.skipped_active == 1
    assert summary.freed_bytes >= 2048
    assert not ws_old_done.get_workspace_path().exists()
    assert ws_old_active.get_workspace_path().exists()
    assert ws_fresh.get_workspace_path().exists()


def test_app_lifespan_runs_startup_ttl_sweep_and_shuts_down_cleanly(
    cleanup_app_and_db,
    tmp_path: Path,
):
    """Entering FastAPI lifespan executes startup workspace TTL cleanup and exits cleanly."""
    from backend.core.config import settings

    old_ws = WorkspaceManager.create(base_dir=tmp_path)
    old_ts = (datetime.now(timezone.utc) - timedelta(hours=72)).timestamp()
    os.utime(old_ws.get_project_path(), (old_ts, old_ts))
    os.utime(old_ws.get_workspace_path(), (old_ts, old_ts))

    fresh_app = create_app()
    with patch.object(settings, "workspace_base_dir", str(tmp_path)), \
         patch.object(settings, "workspace_ttl_hours", 24.0), \
         patch.object(settings, "workspace_cleanup_interval_minutes", 1), \
         patch("backend.main.init_db"):
        with TestClient(fresh_app) as client:
            resp = client.get("/health")
            assert resp.status_code == 200
    assert not old_ws.get_workspace_path().exists()
