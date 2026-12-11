"""Tests for Feature 6: Isolated Project Dependency Resolution."""

from __future__ import annotations

import io
import json
import subprocess
import sys
import zipfile
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.core.config import settings
from backend.database.models import Base
from backend.database.session import get_db
from backend.execution.dependencies import (
    detect_project_dependencies,
    ensure_project_environment,
    resolve_venv_dir,
)
from backend.execution.workspace import WorkspaceManager
from backend.main import create_app
from backend.tools.pytest_runner import run_pytest


@pytest.fixture
def dep_app_and_db(tmp_path: Path):
    db_path = tmp_path / "test_deps.db"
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


def test_detect_dependencies_parses_requirements_and_pyproject_and_blocks_traversal(tmp_path: Path):
    """Manifest detector parses requirements.txt + pyproject.toml and rejects path escapes."""
    empty_proj = tmp_path / "empty_proj"
    empty_proj.mkdir()
    (empty_proj / "requirements.txt").write_text("# comment only\n   \n", encoding="utf-8")
    empty_manifest = detect_project_dependencies(empty_proj)
    assert empty_manifest.has_dependencies is False
    assert empty_manifest.rejected_entries == []

    proj = tmp_path / "rich_proj"
    proj.mkdir()
    (proj / "requirements.txt").write_text(
        "# Core libs\nrequests>=2.31.0\nnumpy==1.26.4  # pinned\n",
        encoding="utf-8",
    )
    (proj / "pyproject.toml").write_text(
        '[project]\nname = "sample"\nversion = "0.1.0"\n'
        'dependencies = ["pydantic>=2.0"]\n\n'
        '[project.optional-dependencies]\ntest = ["pytest-cov>=5.0"]\n',
        encoding="utf-8",
    )
    manifest = detect_project_dependencies(proj)
    assert manifest.has_dependencies is True
    assert manifest.manifests == ["requirements.txt", "pyproject.toml"]
    assert "requests>=2.31.0" in manifest.requirement_lines
    assert "numpy==1.26.4" in manifest.requirement_lines
    assert "pydantic>=2.0" in manifest.pyproject_dependencies
    assert "pytest-cov>=5.0" in manifest.pyproject_dependencies
    assert len(manifest.fingerprint) == 64

    (proj / "requirements.txt").write_text("requests>=2.32.0\n", encoding="utf-8")
    updated = detect_project_dependencies(proj)
    assert updated.fingerprint != manifest.fingerprint

    evil = tmp_path / "evil_proj"
    evil.mkdir()
    (evil / "requirements.txt").write_text("-r ../../etc/passwd\nrequests>=2.0\n", encoding="utf-8")
    evil_manifest = detect_project_dependencies(evil)
    assert any("passwd" in entry or ".." in entry for entry in evil_manifest.rejected_entries)


def test_ensure_environment_provisions_sibling_venv_caches_and_handles_failures(tmp_path: Path):
    """Isolated venv sits outside project/, caches via stamp, re-syncs on edits, and reports errors."""
    wm = WorkspaceManager.create(base_dir=tmp_path)
    pdir = wm.get_project_path()
    (pdir / "requirements.txt").write_text("httpx>=0.27.0\n", encoding="utf-8")

    expected_venv = wm.get_workspace_path() / ".venv"
    assert resolve_venv_dir(pdir) == expected_venv

    calls: list[list[str]] = []

    def fake_run(cmd, *args, **kwargs):
        calls.append(list(cmd))
        # Create fake venv interpreter binary when `python -m venv` runs
        if "-m" in cmd and "venv" in cmd:
            target = Path(cmd[-1])
            py_dir = target / ("Scripts" if Path(sys.executable).name.endswith(".exe") else "bin")
            py_dir.mkdir(parents=True, exist_ok=True)
            py_exe = py_dir / ("python.exe" if Path(sys.executable).name.endswith(".exe") else "python")
            py_exe.write_text("", encoding="utf-8")
        return subprocess.CompletedProcess(cmd, 0, stdout="Successfully installed", stderr="")

    with patch("backend.execution.dependencies._run_dep_subprocess", side_effect=fake_run):
        res1 = ensure_project_environment(pdir)

    assert res1.status == "installed"
    assert res1.has_dependencies is True
    assert Path(res1.venv_dir) == expected_venv
    assert (expected_venv / ".fixsembly_deps.json").exists()
    assert not (pdir / ".venv").exists()  # Never pollutes project directory
    assert len(calls) == 2
    assert calls[0][1:3] == ["-m", "venv"]
    assert "httpx>=0.27.0" in calls[1]
    assert "pytest" in calls[1]  # Automatically ensures pytest inside isolated venv

    # Second call with unchanged manifest uses cached venv without spawning subprocesses
    calls.clear()
    with patch("backend.execution.dependencies._run_dep_subprocess", side_effect=fake_run):
        res2 = ensure_project_environment(pdir)
    assert res2.status == "cached"
    assert calls == []

    # Modifying requirements invalidates fingerprint cache and triggers pip reinstall
    (pdir / "requirements.txt").write_text("httpx>=0.27.0\nrich>=13.0\n", encoding="utf-8")
    with patch("backend.execution.dependencies._run_dep_subprocess", side_effect=fake_run):
        res3 = ensure_project_environment(pdir)
    assert res3.status == "installed"
    assert len(calls) == 1  # venv already exists, only pip install re-runs
    assert "rich>=13.0" in calls[0]

    # Failed pip install returns clean install_failed without poisoning cache, and run_pytest surfaces error
    wm_fail = WorkspaceManager.create(base_dir=tmp_path)
    pdir_fail = wm_fail.get_project_path()
    (pdir_fail / "requirements.txt").write_text("nonexistent-pkg-xyz==99.9.9\n", encoding="utf-8")

    def fake_fail_run(cmd, *args, **kwargs):
        if "-m" in cmd and "venv" in cmd:
            target = Path(cmd[-1])
            py_dir = target / ("Scripts" if Path(sys.executable).name.endswith(".exe") else "bin")
            py_dir.mkdir(parents=True, exist_ok=True)
            py_exe = py_dir / ("python.exe" if Path(sys.executable).name.endswith(".exe") else "python")
            py_exe.write_text("", encoding="utf-8")
            return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
        return subprocess.CompletedProcess(
            cmd,
            1,
            stdout="",
            stderr="ERROR: Could not find a version that satisfies the requirement nonexistent-pkg-xyz==99.9.9",
        )

    with patch("backend.execution.dependencies._run_dep_subprocess", side_effect=fake_fail_run):
        tr = run_pytest(pdir_fail)

    assert tr.success is False
    assert tr.exit_code == 3
    assert "nonexistent-pkg-xyz" in tr.stderr
    assert not ((wm_fail.get_workspace_path() / ".venv") / ".fixsembly_deps.json").exists()


def test_run_pytest_and_api_expose_dependency_resolution_status_and_exclude_venv_from_zip(
    dep_app_and_db,
    tmp_path: Path,
):
    """Uploading and running a project with requirements.txt uses isolated python and excludes .venv from ZIP."""
    app, _ = dep_app_and_db
    client = TestClient(app)

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("requirements.txt", "sampledep==1.2.3\n")
        zf.writestr("app.py", "import os\n\ndef get_venv():\n    return os.environ.get('VIRTUAL_ENV', '')\n")
        zf.writestr(
            "test_app.py",
            "from app import get_venv\n\ndef test_isolated_env():\n    assert '.venv' in get_venv()\n",
        )

    def fake_dep_run(cmd, *args, **kwargs):
        if "-m" in cmd and "venv" in cmd:
            target = Path(cmd[-1])
            py_dir = target / ("Scripts" if Path(sys.executable).name.endswith(".exe") else "bin")
            py_dir.mkdir(parents=True, exist_ok=True)
        return subprocess.CompletedProcess(cmd, 0, stdout="Successfully installed sampledep-1.2.3 pytest", stderr="")

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.execution.dependencies._run_dep_subprocess", side_effect=fake_dep_run), \
         patch("backend.execution.dependencies._venv_python_path", return_value=Path(sys.executable)), \
         patch.object(settings, "dependency_isolation_enabled", True):
        up = client.post(
            "/api/projects/upload",
            files={"file": ("dep_proj.zip", buf.getvalue(), "application/zip")},
        )
        assert up.status_code == 201
        project_id = up.json()["project_id"]

        cr = client.post("/api/runs", json={"project_id": project_id, "max_iterations": 2})
        assert cr.status_code == 201
        data = cr.json()
        run_id = data["run_id"]
        assert data["status"] == "passed"
        assert data["initial_test_results"]["passed"] == 1

        st = client.get(f"/api/runs/{run_id}/status")
        assert st.status_code == 200
        sdata = st.json()
        assert sdata["dependencies"] is not None
        assert sdata["dependencies"]["manifests"] == ["requirements.txt"]
        assert "sampledep==1.2.3" in sdata["dependencies"]["dependencies"]
        assert any(ev["event_type"] == "dependencies_resolved" for ev in sdata["timeline"])

        res = client.get(f"/api/runs/{run_id}/results")
        assert res.status_code == 200
        assert res.json()["dependencies"]["manifests"] == ["requirements.txt"]

        rep = client.get(f"/api/runs/{run_id}/report")
        assert rep.status_code == 200
        assert "requirements.txt" in rep.text

        dl = client.get(f"/api/runs/{run_id}/download")
        assert dl.status_code == 200
        with zipfile.ZipFile(io.BytesIO(dl.content), "r") as out_zip:
            names = out_zip.namelist()
            assert not any(".venv" in name for name in names)


def test_unsafe_manifest_and_disabled_isolation_behavior(dep_app_and_db, tmp_path: Path):
    """Unsafe requirement paths fail before subprocess execution; disabling isolation skips venv."""
    app, _ = dep_app_and_db
    client = TestClient(app)

    evil_buf = io.BytesIO()
    with zipfile.ZipFile(evil_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("requirements.txt", "--index-url https://evil.example/simple\npytest>=8.0\n")
        zf.writestr("test_ok.py", "def test_ok():\n    assert True\n")

    with patch("backend.api.projects.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.api.runs.settings.workspace_base_dir", str(tmp_path)), \
         patch("backend.execution.dependencies._run_dep_subprocess") as mock_sub:
        up = client.post(
            "/api/projects/upload",
            files={"file": ("evil_dep.zip", evil_buf.getvalue(), "application/zip")},
        )
        assert up.status_code == 201
        cr = client.post("/api/runs", json={"project_id": up.json()["project_id"], "max_iterations": 1})
        assert cr.status_code == 201
        data = cr.json()
        assert data["status"] == "failed"
        assert data["initial_test_results"]["exit_code"] == 3
        mock_sub.assert_not_called()

        st = client.get(f"/api/runs/{data['run_id']}/status").json()
        assert st["dependencies"]["status"] == "rejected_manifest"
        assert any(ev["event_type"] == "dependencies_failed" for ev in st["timeline"])

    # When dependency isolation is disabled, normal pytest runs directly with zero venv setup
    wm = WorkspaceManager.create(base_dir=tmp_path)
    pdir = wm.get_project_path()
    (pdir / "requirements.txt").write_text("somepkg==1.0.0\n", encoding="utf-8")
    with patch.object(settings, "dependency_isolation_enabled", False), \
         patch("backend.execution.dependencies._run_dep_subprocess") as mock_sub:
        disabled_res = ensure_project_environment(pdir)
    assert disabled_res.status == "skipped_disabled"
    assert disabled_res.python_executable == sys.executable
    mock_sub.assert_not_called()
