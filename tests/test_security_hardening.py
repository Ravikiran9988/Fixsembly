from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.api.auth import get_optional_current_user
from backend.api.runs import _check_run_access, create_run
from backend.core.config import Settings, settings
from backend.execution.factory import (
    UnsafeLocalExecutionError,
    get_execution_backend,
)
from backend.execution.workspace import PathTraversalError, WorkspaceManager
from backend.main import create_app


def test_optional_auth_does_not_downgrade_invalid_bearer_token():
    with pytest.raises(HTTPException) as exc_info:
        get_optional_current_user("Bearer definitely-not-a-valid-token", db=None)

    assert exc_info.value.status_code == 401


def test_optional_auth_allows_requests_without_credentials():
    assert get_optional_current_user(None, db=None) is None


def test_guest_run_routes_require_a_session_id(monkeypatch):
    # The strict missing-session behaviour is required in production.
    monkeypatch.setattr(settings, "env", "production")
    # Settings is a Pydantic model: patch the method on its class, not the
    # singleton instance, so monkeypatch teardown can restore it safely.
    monkeypatch.setattr(Settings, "validate_production_llm_config", lambda self: None)
    client = TestClient(create_app())
    response = client.get("/api/runs/nonexistent/status")

    assert response.status_code == 401
    assert "guest session" in response.json()["detail"].lower()


def test_production_never_uses_the_local_uploaded_code_runner(monkeypatch):
    monkeypatch.setenv("ENV", "production")
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    monkeypatch.setattr(settings, "execution_backend", "local")
    monkeypatch.setattr(settings, "use_docker_sandbox", False)

    with pytest.raises(UnsafeLocalExecutionError, match="durable worker queue"):
        get_execution_backend()


def test_local_execution_remains_available_outside_production(monkeypatch):
    monkeypatch.setenv("ENV", "test")
    monkeypatch.setenv("ENVIRONMENT", "test")
    monkeypatch.setattr(settings, "execution_backend", "local")
    monkeypatch.setattr(settings, "use_docker_sandbox", False)

    assert get_execution_backend().name == "local"


def test_agent_paths_cannot_escape_the_extracted_project(tmp_path):
    workspace = WorkspaceManager.create(base_dir=tmp_path)
    try:
        safe_file = workspace.safe_path("src/module.py")
        assert safe_file == workspace.get_project_path() / "src" / "module.py"

        with pytest.raises(PathTraversalError):
            workspace.safe_path("../outside.py")
    finally:
        workspace.cleanup()



def test_authenticated_user_cannot_access_guest_owned_run():
    guest_run = SimpleNamespace(user_id=None, guest_id="guest-session-owner")
    attacker = SimpleNamespace(id="registered-user", is_superuser=False)

    with pytest.raises(HTTPException) as exc_info:
        _check_run_access(guest_run, attacker)

    assert exc_info.value.status_code == 403


def test_authenticated_user_cannot_create_run_for_another_users_project():
    private_project = SimpleNamespace(user_id="project-owner", guest_id=None)
    db = MagicMock()
    db.get.return_value = private_project
    request = SimpleNamespace(
        project_id="private-project-id",
        custom_instructions=None,
        max_iterations=2,
    )
    attacker = SimpleNamespace(id="different-user", is_superuser=False)

    with pytest.raises(HTTPException) as exc_info:
        create_run(request, db, attacker)

    assert exc_info.value.status_code == 403
    db.add.assert_not_called()



def test_invalid_bearer_token_never_falls_back_to_guest_session():
    client = TestClient(create_app())
    response = client.get(
        "/api/runs/nonexistent/status",
        headers={
            "Authorization": "Bearer invalid-token",
            "X-Guest-Session-ID": "a" * 64,
        },
    )

    assert response.status_code == 401
    assert "invalid" in response.json()["detail"].lower()


def test_production_guest_run_routes_reject_short_session_ids(monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    # Settings is a Pydantic model: patch the method on its class, not the
    # singleton instance, so monkeypatch teardown can restore it safely.
    monkeypatch.setattr(Settings, "validate_production_llm_config", lambda self: None)
    client = TestClient(create_app())
    response = client.get(
        "/api/runs/nonexistent/status",
        headers={"X-Guest-Session-ID": "short-session"},
    )

    assert response.status_code == 401
    assert "32 characters" in response.json()["detail"]
