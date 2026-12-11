"""
backend.execution package.

Provides execution backend abstractions and isolated sandbox implementations.
"""

from backend.execution.base import ExecutionBackend
from backend.execution.dependencies import (
    detect_project_dependencies,
    ensure_project_environment,
    get_workspace_dependency_status,
    resolve_venv_dir,
)
from backend.execution.docker import DockerExecutionBackend, DockerNotAvailable
from backend.execution.factory import get_execution_backend
from backend.execution.local import LocalExecutionBackend

__all__ = [
    "ExecutionBackend",
    "LocalExecutionBackend",
    "DockerExecutionBackend",
    "DockerNotAvailable",
    "get_execution_backend",
    "detect_project_dependencies",
    "ensure_project_environment",
    "get_workspace_dependency_status",
    "resolve_venv_dir",
]
