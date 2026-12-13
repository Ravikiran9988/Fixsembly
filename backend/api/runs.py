"""
Runs API — Phase 2 / Phase 6.

POST /api/runs                    — create a run and execute initial pytest
GET  /api/runs/{run_id}           — get run status and metadata
GET  /api/runs/{run_id}/results   — get detailed test results
GET  /api/runs/{run_id}/download  — download repaired project as ZIP

Phase 2: runs execute the test suite only — no LLM agents yet.
LangGraph agents are wired in Phase 4.
"""

from __future__ import annotations

import asyncio
import fnmatch
import io
import json
import zipfile
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, Body, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import update
from sqlalchemy.orm import Session
from starlette.responses import Response, StreamingResponse

from backend.api.auth import get_optional_current_user
from backend.core.config import settings
from backend.core.logging import get_logger
from backend.database.models import Event, Iteration, Project, Run, User
from backend.database.persistence import upsert_iteration
from backend.database.session import SessionLocal, get_db
from backend.execution import get_execution_backend
from backend.jobs import enqueue_job, worker_is_available
from backend.execution.dependencies import get_workspace_dependency_status
from backend.execution.factory import UnsafeLocalExecutionError
from backend.execution.workspace import WorkspaceError, WorkspaceManager, cleanup_workspace_path
from backend.graph.graph import run_repair_workflow
from backend.llm.factory import get_llm_provider
from backend.tools.pytest_runner import TestResult

logger = get_logger(__name__)

# ── Security exclusion rules for the download ZIP ─────────────────────────────

# Directory/component names that are always excluded from the download ZIP
_EXCLUDED_DIR_COMPONENTS: frozenset[str] = frozenset({
    ".git",
    "__pycache__",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    ".tox",
    ".venv",
    "venv",
    "node_modules",
})

# Glob patterns matched against the *filename* (not full path)
_EXCLUDED_FILENAME_PATTERNS: tuple[str, ...] = (
    ".env",
    ".env.*",
    "*.db",
    "*.db-shm",
    "*.db-wal",
    "*.pyc",
    "*.pyo",
    "secrets",
    "credentials",
    ".DS_Store",
    "Thumbs.db",
)


def _is_excluded(file_path: Path, project_root: Path) -> bool:
    """
    Return True if *file_path* should be excluded from the download ZIP.

    Checks
    ------
    1. Any path component matches an excluded directory name.
    2. The filename matches an excluded glob pattern.
    """
    try:
        rel = file_path.relative_to(project_root)
    except ValueError:
        # Path is outside the project root — always exclude
        return True

    # Check every component of the relative path
    for part in rel.parts:
        if part in _EXCLUDED_DIR_COMPONENTS:
            return True

    # Check filename against glob patterns
    fname = file_path.name
    for pattern in _EXCLUDED_FILENAME_PATTERNS:
        if fnmatch.fnmatch(fname, pattern):
            return True

    return False

router = APIRouter(prefix=f"{settings.api_prefix}/runs", tags=["runs"])


# ── Request / Response schemas ────────────────────────────────────────────────

class RunCreateRequest(BaseModel):
    project_id: str = Field(description="ID of an uploaded project")
    max_iterations: int = Field(default=5, ge=1, le=10)
    custom_instructions: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional user hints or constraints for the repair agents",
    )


class RunRetryRequest(BaseModel):
    max_iterations: int | None = Field(default=None, ge=1, le=10)
    custom_instructions: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional updated hints or constraints for retry",
    )


class RunResponse(BaseModel):
    run_id: str
    project_id: str
    status: str
    max_iterations: int
    current_iteration: int
    created_at: str
    started_at: str | None = None
    finished_at: str | None = None
    final_summary: str | None = None
    custom_instructions: str | None = None
    initial_test_results: dict | None = None


class TestResultSchema(BaseModel):
    passed: int
    failed: int
    errors: int
    skipped: int
    exit_code: int
    success: bool
    duration: float
    stdout: str
    stderr: str


class IterationSchema(BaseModel):
    iteration_number: int
    iteration: int | None = None
    tests_passed: int | None = None
    tests_failed: int | None = None
    approved: bool | None = None
    duration_seconds: float | None = None
    stage_timings: dict | None = None
    token_usage: dict | None = None
    test_results: dict | None = None
    architecture_plan: dict | None = None
    code_changes: list | dict | None = None
    review_result: dict | None = None

    # Nested structured fields matching conceptual schema
    architect: dict | None = None
    coder: dict | list | None = None
    tests: dict | None = None
    reviewer: dict | None = None


class RunResultsResponse(BaseModel):
    run_id: str
    status: str
    iterations: list[IterationSchema]
    iteration_details: list[IterationSchema] | None = None
    final_summary: str | None = None
    tests_passed: int | None = None
    tests_failed: int | None = None
    reviewer_approved: bool | None = None
    total_iterations: int | None = None
    duration: float | None = None
    termination_reason: str | None = None
    token_usage: dict | None = None
    dependencies: dict | None = None


# ── Helpers ───────────────────────────────────────────────────────────────────

def _dt(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


def resolve_run(db: Session, run_id: str) -> Run | None:
    """Resolve a Run model by exact UUID, prefixed string (RUN-XXXXXXXX), or short 8-char ID."""
    if not run_id:
        return None
    clean_id = run_id.strip()

    # 1. Direct exact lookup first
    run = db.get(Run, clean_id)
    if run:
        return run

    # 2. Try stripping RUN- prefix
    if clean_id.upper().startswith("RUN-"):
        stripped_id = clean_id[4:]
        run = db.get(Run, stripped_id)
        if run:
            return run
        clean_id = stripped_id

    # 3. Prefix lookup for short IDs
    if len(clean_id) >= 4:
        run = db.query(Run).filter(Run.id.ilike(f"{clean_id}%")).first()
        if run:
            return run
    return None



def _get_run_or_404(run_id: str, db: Session) -> Run:
    run = resolve_run(db, run_id)
    if not run:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")
    return run


def _check_run_access(run: Run, current_user: User | None) -> None:
    """Enforce exact ownership for authenticated users; guests are checked by middleware."""
    if current_user is not None and not current_user.is_superuser:
        if run.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to access this repair run",
            )


def _aggregate_run_token_usage(iterations: list[Iteration]) -> dict[str, int] | None:
    """Sum token usage across all recorded iterations for a run."""
    prompt_t = 0
    completion_t = 0
    total_t = 0
    found = False
    for it in iterations:
        tu = it.token_usage
        if not isinstance(tu, dict) or not tu:
            continue
        tot = tu.get("total")
        if isinstance(tot, dict):
            found = True
            prompt_t += int(tot.get("prompt_tokens", 0) or 0)
            completion_t += int(tot.get("completion_tokens", 0) or 0)
            total_t += int(tot.get("total_tokens", 0) or 0)
        else:
            for k, v in tu.items():
                if k == "total" or not isinstance(v, dict):
                    continue
                found = True
                prompt_t += int(v.get("prompt_tokens", 0) or 0)
                completion_t += int(v.get("completion_tokens", 0) or 0)
                total_t += int(v.get("total_tokens", 0) or 0)
    if not found:
        return None
    return {
        "prompt_tokens": prompt_t,
        "completion_tokens": completion_t,
        "total_tokens": total_t or (prompt_t + completion_t),
    }


def _emit_event(
    db: Session,
    run_id: str,
    agent: str,
    event_type: str,
    payload: dict | None = None,
    iteration: int | None = None,
) -> None:
    ev = Event(
        run_id=run_id,
        agent=agent,
        event_type=event_type,
        payload=payload or {},
        iteration_number=iteration,
    )
    db.add(ev)
    db.flush()


# ── Endpoints ─────────────────────────────────────────────────────────────────

def _clone_clean_project_for_retry(
    original_project: Project,
    user_id: str | None,
    guest_id: str | None,
    db: Session,
) -> Project:
    """Create a fresh isolated Project workspace from the original baseline archive."""
    archive_bytes = original_project.archive_data
    if not archive_bytes:
        try:
            old_ws = WorkspaceManager.from_id(
                _workspace_id_from_project(original_project),
                base_dir=settings.workspace_path,
            )
            proj_root = old_ws.get_project_path().resolve()
            buf = io.BytesIO()
            with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
                for p in sorted(proj_root.rglob("*")):
                    if p.is_file() and not _is_excluded(p.resolve(), proj_root):
                        zf.write(p.resolve(), str(p.resolve().relative_to(proj_root)))
            archive_bytes = buf.getvalue()
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Original project archive unavailable for retry: {exc}",
            ) from exc

    from backend.tools.git_tools import init_repo

    new_ws = WorkspaceManager.create(base_dir=settings.workspace_path)
    try:
        effective_root = new_ws.extract_project(archive_bytes)
        new_ws.set_project_root(effective_root)
        init_repo(effective_root)
    except Exception as exc:
        new_ws.cleanup()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to provision retry workspace: {exc}",
        ) from exc

    file_count = sum(1 for _ in effective_root.rglob("*.py"))
    cloned = Project(
        user_id=user_id,
        guest_id=guest_id,
        name=original_project.name,
        original_filename=original_project.original_filename,
        workspace_path=str(new_ws.get_workspace_path()),
        file_count=file_count,
        size_bytes=len(archive_bytes),
        archive_data=archive_bytes,
    )
    db.add(cloned)
    db.flush()
    return cloned


def _execute_baseline_run(
    project: Project,
    max_iterations: int,
    custom_instructions: str | None,
    user_id: str | None,
    guest_id: str | None,
    db: Session,
    run_record: Run | None = None,
) -> tuple[Run, TestResult, WorkspaceManager]:
    """Create a Run record, reattach workspace, execute baseline pytest, and commit."""
    try:
        backend = get_execution_backend()
    except UnsafeLocalExecutionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    now = datetime.now(timezone.utc)
    run = run_record or Run(
        user_id=user_id,
        guest_id=guest_id,
        project_id=project.id,
        status="running",
        max_iterations=max_iterations,
        current_iteration=1,
        custom_instructions=custom_instructions,
        started_at=now,
    )
    if run_record is not None:
        run.status = "running"
        run.max_iterations = max_iterations
        run.current_iteration = 1
        run.custom_instructions = custom_instructions
        run.started_at = now
        run.finished_at = None
        run.final_summary = None
    else:
        db.add(run)
    db.flush()

    _emit_event(db, run.id, "system", "run_started", {"project_id": project.id})
    logger.info("Run %s started for project %s", run.id, project.id)

    try:
        workspace = WorkspaceManager.from_id(
            _workspace_id_from_project(project),
            base_dir=settings.workspace_path,
            archive_data=project.archive_data,
        )
        project_path = workspace.get_project_path()
    except WorkspaceError as exc:
        run.status = "error"
        run.finished_at = datetime.now(timezone.utc)
        run.final_summary = f"Workspace error: {exc}"
        _emit_event(db, run.id, "system", "error", {"detail": str(exc)})
        raise HTTPException(status_code=500, detail=f"Workspace not found: {exc}") from exc

    _emit_event(db, run.id, "tester", "tool_call", {"tool": "run_pytest"}, iteration=1)

    result: TestResult = backend.run_pytest(project_path)

    dep_info = get_workspace_dependency_status(project_path)
    if dep_info:
        dep_ev_type = (
            "dependencies_resolved"
            if dep_info.get("isolated")
            else ("dependencies_failed" if result.exit_code == 3 else "dependencies_detected")
        )
        _emit_event(
            db,
            run.id,
            "system",
            dep_ev_type,
            {
                "agent": "Dependency Resolver",
                "manifests": dep_info.get("manifests", []),
                "packages": len(dep_info.get("dependencies", [])),
                "status": dep_info.get("status"),
                "description": (
                    f"Isolated virtualenv {dep_info.get('status')} for {', '.join(dep_info.get('manifests', []))} "
                    f"({len(dep_info.get('dependencies', []))} package(s))."
                ),
            },
            iteration=1,
        )

    upsert_iteration(
        db=db,
        run_id=run.id,
        iteration_number=1,
        test_results=result.model_dump(),
        tests_passed=result.passed,
        tests_failed=result.failed,
        approved=True if result.success else None,
        duration_seconds=result.duration,
        stage_timings={"initial_test": result.duration},
    )

    _emit_event(
        db,
        run.id,
        "tester",
        "agent_output",
        {
            "passed": result.passed,
            "failed": result.failed,
            "exit_code": result.exit_code,
            "success": result.success,
        },
        iteration=1,
    )

    # Cancellation can arrive while pytest is running in the worker. Use a
    # conditional update so the baseline result never overwrites "cancelled".
    db.execute(
        update(Run)
        .where(Run.id == run.id, Run.status != "cancelled")
        .values(
            status="passed" if result.success else "failed",
            finished_at=datetime.now(timezone.utc),
            final_summary=(
                f"Initial test run: {result.passed} passed, {result.failed} failed"
                + (" — all tests pass!" if result.success else " — failures detected")
            ),
        )
    )
    db.commit()
    db.refresh(run)
    return run, result, workspace


def _launch_repair_execution(
    run: Run,
    workspace: WorkspaceManager,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session,
) -> None:
    """Transition a run into live repair execution and schedule LangGraph worker."""
    project_path = str(workspace.get_project_path())

    run.status = "running"
    run.started_at = datetime.now(timezone.utc)
    run.finished_at = None
    run.final_summary = None

    has_init_ev = (
        db.query(Event)
        .filter(Event.run_id == run.id, Event.event_type == "INITIAL_TEST_COMPLETED")
        .first()
    )
    if not has_init_ev:
        baseline_it = (
            db.query(Iteration)
            .filter(Iteration.run_id == run.id, Iteration.iteration_number == 1)
            .first()
        )
        t_res = (baseline_it.test_results or {}) if baseline_it else {}
        passed_n = int(t_res.get("passed", baseline_it.tests_passed or 0) if baseline_it else 0)
        failed_n = int(t_res.get("failed", baseline_it.tests_failed or 0) if baseline_it else 0)
        exit_c = int(t_res.get("exit_code", 1 if failed_n else 0))
        _emit_event(
            db,
            run.id,
            "tester",
            "INITIAL_TEST_COMPLETED",
            {
                "node": "initial_test",
                "agent": "Test Agent",
                "phase": "Repository Assessment",
                "description": (
                    f"Initial assessment completed: {passed_n} passed, {failed_n} failed "
                    f"(Pytest exit code {exit_c})."
                ),
                "exit_code": exit_c,
                "passed": passed_n,
                "failed": failed_n,
                "duration": t_res.get("duration", 0.0),
            },
            iteration=0,
        )

    db.commit()

    provider = get_llm_provider()
    resolved_id = run.id
    run_custom_instructions = run.custom_instructions
    run_max_iterations = run.max_iterations
    ws_id = workspace.workspace_id
    app_ref = request.app

    def _async_repair():
        db_override = getattr(app_ref, "dependency_overrides", {}).get(get_db)
        bg_db: Session | None = None
        if db_override:
            try:
                bg_db = next(db_override())
            except Exception:
                bg_db = None
        if bg_db is None:
            session_factory = getattr(getattr(app_ref, "state", None), "db_session_factory", SessionLocal)
            bg_db = session_factory()
        try:
            run_repair_workflow(
                run_id=resolved_id,
                workspace_id=ws_id,
                project_path=project_path,
                llm_provider=provider,
                db=bg_db,
                max_iterations=run_max_iterations,
                custom_instructions=run_custom_instructions,
            )
        finally:
            bg_db.close()

    background_tasks.add_task(_async_repair)


@router.post(
    "",
    response_model=RunResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Start a repair run for an uploaded project",
)
def create_run(
    body: RunCreateRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> RunResponse:
    """
    Create a repair run and execute the initial pytest pass.
    """
    project = db.get(Project, body.project_id)
    if not project:
        raise HTTPException(
            status_code=404,
            detail=f"Project {body.project_id!r} not found. Upload it first.",
        )
    if current_user is not None and not current_user.is_superuser:
        if project.user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to start a repair for this project.",
            )

    cleaned_instructions = (body.custom_instructions or "").strip() or None
    guest_id = project.guest_id if current_user is None else None
    user_id = current_user.id if current_user else None

    if settings.worker_queue_enabled:
        if not worker_is_available(db):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No repair worker is available. Start the Fixsembly worker and retry.",
            )
        if settings.is_production and settings.execution_backend != "docker":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Production repair jobs require the isolated Docker worker backend.",
            )
        run = Run(
            user_id=user_id,
            guest_id=guest_id,
            project_id=project.id,
            status="pending",
            max_iterations=body.max_iterations,
            current_iteration=0,
            custom_instructions=cleaned_instructions,
        )
        db.add(run)
        db.flush()
        _emit_event(
            db, run.id, "system", "run_queued",
            {"project_id": project.id, "job_type": "baseline"},
        )
        enqueue_job(db, run_id=run.id, job_type="baseline")
        db.commit()
        return RunResponse(
            run_id=run.id,
            project_id=run.project_id,
            status=run.status,
            max_iterations=run.max_iterations,
            current_iteration=run.current_iteration,
            created_at=run.created_at.isoformat(),
            started_at=None,
            finished_at=None,
            custom_instructions=run.custom_instructions,
            initial_test_results=None,
        )

    run, result, _ = _execute_baseline_run(
        project=project,
        max_iterations=body.max_iterations,
        custom_instructions=cleaned_instructions,
        user_id=user_id,
        guest_id=guest_id,
        db=db,
    )

    return RunResponse(
        run_id=run.id,
        project_id=run.project_id,
        status=run.status,
        max_iterations=run.max_iterations,
        current_iteration=run.current_iteration,
        created_at=run.created_at.isoformat(),
        started_at=run.started_at.isoformat() if run.started_at else None,
        finished_at=run.finished_at.isoformat() if run.finished_at else None,
        custom_instructions=run.custom_instructions,
        initial_test_results=result.model_dump(),
    )


@router.post(
    "/{run_id}/repair",
    status_code=status.HTTP_202_ACCEPTED,
    summary="Start the autonomous self-healing LangGraph repair loop",
)
def start_repair_loop(
    run_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> dict[str, str]:
    """
    Launch the LangGraph repair graph in the background for run `run_id`.
    """
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    if settings.worker_queue_enabled:
        if not worker_is_available(db):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No repair worker is available. Start the Fixsembly worker and retry.",
            )
        if settings.is_production and settings.execution_backend != "docker":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Production repair jobs require the isolated Docker worker backend.",
            )
        has_baseline = (
            db.query(Iteration)
            .filter(Iteration.run_id == run.id, Iteration.iteration_number == 1)
            .first()
        )
        if run.status == "pending" or (run.status == "running" and has_baseline is None):
            run.repair_requested = True
            _emit_event(
                db, run.id, "system", "repair_queued",
                {"job_type": "repair", "waiting_for": "baseline"},
            )
            db.commit()
            return {
                "run_id": run.id,
                "status": "pending",
                "message": "Repair request recorded; the worker will start it after baseline assessment.",
            }
        if run.status in {"passed", "already_passing"}:
            return {
                "run_id": run.id,
                "status": run.status,
                "message": "Baseline tests already pass; no repair iteration is required.",
            }
        if run.status == "running":
            return {
                "run_id": run.id,
                "status": "running",
                "message": "This run is already being processed by a worker.",
            }
        if run.status not in {"failed", "stalled", "partially_repaired", "reviewer_rejected", "test_error", "timeout"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Run cannot be repaired from status {run.status!r}.",
            )
        run.status = "pending"
        run.finished_at = None
        run.started_at = None
        run.repair_requested = False
        enqueue_job(db, run_id=run.id, job_type="repair")
        _emit_event(
            db, run.id, "system", "repair_queued",
            {"job_type": "repair"},
        )
        db.commit()
        return {
            "run_id": run.id,
            "status": "pending",
            "message": "Durable repair job queued for the isolated worker.",
        }

    try:
        get_execution_backend()
    except UnsafeLocalExecutionError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    project = db.get(Project, run.project_id)
    if not project:
        raise HTTPException(status_code=404, detail=f"Project for run {run_id!r} not found.")

    workspace = WorkspaceManager.from_id(
        _workspace_id_from_project(project),
        base_dir=settings.workspace_path,
        archive_data=project.archive_data,
    )
    _launch_repair_execution(run, workspace, request, background_tasks, db)

    return {
        "run_id": run.id,
        "status": "running",
        "message": "Self-healing repair graph launched in background.",
    }


@router.post(
    "/{run_id}/retry",
    response_model=RunResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create and launch a fresh isolated retry run from a previous run",
)
def retry_run(
    run_id: str,
    request: Request,
    background_tasks: BackgroundTasks,
    body: RunRetryRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> RunResponse:
    """Clone the baseline project into a fresh workspace and launch a new repair run."""
    original_run = _get_run_or_404(run_id, db)
    _check_run_access(original_run, current_user)
    if not settings.worker_queue_enabled:
        try:
            get_execution_backend()
        except UnsafeLocalExecutionError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
    elif settings.is_production and settings.execution_backend != "docker":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Production retries require the isolated Docker worker backend.",
        )
    if settings.worker_queue_enabled and not worker_is_available(db):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="No repair worker is available. Start the Fixsembly worker and retry.",
        )

    if original_run.status in {"running", "pending"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot retry run {original_run.id!r} while status is {original_run.status!r}.",
        )

    original_project = db.get(Project, original_run.project_id)
    if not original_project:
        raise HTTPException(
            status_code=404,
            detail=f"Project for run {original_run.id!r} not found.",
        )

    owner_user_id = (
        original_run.user_id
        if original_run.user_id is not None
        else (current_user.id if current_user else None)
    )
    owner_guest_id = (
        None
        if owner_user_id is not None
        else (original_run.guest_id or original_project.guest_id)
    )

    eff_max = (
        body.max_iterations
        if (body is not None and body.max_iterations is not None)
        else original_run.max_iterations
    )
    if body is not None and body.custom_instructions is not None:
        eff_instructions = body.custom_instructions.strip() or None
    else:
        eff_instructions = original_run.custom_instructions

    cloned_project = _clone_clean_project_for_retry(
        original_project=original_project,
        user_id=owner_user_id,
        guest_id=owner_guest_id,
        db=db,
    )

    if settings.worker_queue_enabled:
        new_run = Run(
            user_id=owner_user_id,
            guest_id=owner_guest_id,
            project_id=cloned_project.id,
            status="pending",
            max_iterations=eff_max,
            current_iteration=0,
            custom_instructions=eff_instructions,
            repair_requested=True,
        )
        db.add(new_run)
        db.flush()
        _emit_event(
            db, new_run.id, "system", "run_queued",
            {"project_id": cloned_project.id, "job_type": "baseline", "repair_requested": True},
        )
        enqueue_job(db, run_id=new_run.id, job_type="baseline")
        db.commit()
        return RunResponse(
            run_id=new_run.id,
            project_id=new_run.project_id,
            status=new_run.status,
            max_iterations=new_run.max_iterations,
            current_iteration=new_run.current_iteration,
            created_at=new_run.created_at.isoformat(),
            started_at=None,
            finished_at=None,
            custom_instructions=new_run.custom_instructions,
            initial_test_results=None,
        )

    new_run, result, workspace = _execute_baseline_run(
        project=cloned_project,
        max_iterations=eff_max,
        custom_instructions=eff_instructions,
        user_id=owner_user_id,
        guest_id=owner_guest_id,
        db=db,
    )

    if not result.success:
        _launch_repair_execution(new_run, workspace, request, background_tasks, db)

    return RunResponse(
        run_id=new_run.id,
        project_id=new_run.project_id,
        status=new_run.status,
        max_iterations=new_run.max_iterations,
        current_iteration=new_run.current_iteration,
        created_at=new_run.created_at.isoformat(),
        started_at=new_run.started_at.isoformat() if new_run.started_at else None,
        finished_at=new_run.finished_at.isoformat() if new_run.finished_at else None,
        custom_instructions=new_run.custom_instructions,
        initial_test_results=result.model_dump(),
    )


@router.post(
    "/{run_id}/cancel",
    summary="Cancel an in-progress repair run",
)
def cancel_run(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> dict[str, str]:
    """
    Cancel an active repair run.
    """
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    terminal_statuses = {
        "passed", "already_passing", "failed", "stalled",
        "error", "cancelled", "test_error", "reviewer_rejected",
        "timeout", "partially_repaired",
    }
    if run.status in terminal_statuses:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Run {run_id!r} is already in terminal state {run.status!r}.",
        )

    run.status = "cancelled"
    run.finished_at = datetime.now(timezone.utc)
    run.final_summary = "Repair run cancelled by user."
    _emit_event(
        db,
        run.id,
        "system",
        "REPAIR_CANCELLED",
        {
            "node": "system",
            "agent": "System",
            "phase": "Repair Cancelled",
            "description": "User requested run cancellation.",
        },
        iteration=run.current_iteration,
    )
    db.commit()

    return {
        "run_id": run_id,
        "status": "cancelled",
        "message": "Repair run cancelled successfully.",
    }


@router.delete(
    "/{run_id}",
    summary="Delete a completed repair run and reclaim its isolated workspace",
)
def delete_run(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> dict:
    """Delete a terminal repair run, cascading its iterations/events and orphaned workspace."""
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    if run.status in {"running", "pending"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete an active repair run. Cancel it first.",
        )

    target_run_id = run.id
    project = db.get(Project, run.project_id) if run.project_id else None
    sibling_runs = (
        db.query(Run)
        .filter(Run.project_id == run.project_id, Run.id != target_run_id)
        .count()
        if run.project_id
        else 0
    )

    ws_to_clean: str | None = None
    if project is not None and sibling_runs == 0:
        other_ws_refs = (
            db.query(Project)
            .filter(Project.workspace_path == project.workspace_path, Project.id != project.id)
            .count()
        )
        if other_ws_refs == 0 and project.workspace_path:
            ws_to_clean = project.workspace_path

    db.delete(run)
    db.flush()
    if project is not None and sibling_runs == 0:
        db.delete(project)
    db.commit()

    workspace_cleaned = False
    if ws_to_clean:
        try:
            workspace_cleaned = cleanup_workspace_path(
                ws_to_clean,
                base_dir=settings.workspace_path,
            )
        except Exception as exc:
            logger.warning("Workspace cleanup failed for deleted run %s: %s", target_run_id, exc)

    return {
        "run_id": target_run_id,
        "deleted": True,
        "workspace_cleaned": workspace_cleaned,
        "message": "Repair run deleted successfully.",
    }


@router.get(
    "/{run_id}/status",
    summary="Get live status and progress metrics of a repair run",
)
def get_run_status(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> dict:
    """
    Return detailed status, iteration progress, test metrics, real-time node state, and timeline.
    """
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    # Get iterations
    iterations = (
        db.query(Iteration)
        .filter(Iteration.run_id == run.id)
        .order_by(Iteration.iteration_number.asc())
        .all()
    )

    # Get events
    events = (
        db.query(Event)
        .filter(Event.run_id == run.id)
        .order_by(Event.created_at.asc())
        .all()
    )


    latest_it = iterations[-1] if iterations else None

    if latest_it and latest_it.tests_failed is not None:
        tests_passed = (latest_it.tests_failed == 0)
    else:
        tests_passed = True if run.status in ("passed", "already_passing") else False

    if latest_it and latest_it.review_result:
        review_approved = latest_it.review_result.get("approved", False)
    else:
        review_approved = True if run.status in ("passed", "already_passing") else False

    # Determine current node, agent, phase, and action from events
    cur_node = "initial_test"
    cur_agent = "Test Agent"
    cur_phase = "Repository Assessment"
    cur_action_desc = "Initializing autonomous repair pipeline..."
    cur_file = None

    if events:
        last_ev = events[-1]
        payload = last_ev.payload or {}
        cur_node = payload.get("node", last_ev.agent)
        cur_agent = payload.get("agent", last_ev.agent.replace("_", " ").title() + " Agent")
        cur_phase = payload.get("phase", "Autonomous Execution")
        cur_action_desc = payload.get("description", last_ev.event_type.replace("_", " ").title())
        cur_file = payload.get("file_path") or payload.get("file")

    # If run has reached a terminal state, reflect terminal phase
    if run.status in ("passed", "already_passing"):
        cur_phase = "Repair Complete & Verified"
        cur_action_desc = "All pytest assertions passed and reviewer approved patch."
    elif run.status == "partially_repaired":
        cur_phase = "Partially Repaired"
        cur_action_desc = "Some failing assertions fixed, but remaining failures exceeded iteration limit."
    elif run.status == "reviewer_rejected":
        cur_phase = "Reviewer Rejected"
        cur_action_desc = "Tests passed, but Reviewer Agent rejected patch for safety or regression risk."
    elif run.status == "test_error":
        cur_phase = "Test Execution Error"
        cur_action_desc = "Pytest execution encountered a collection error or syntax crash."
    elif run.status == "timeout":
        cur_phase = "Execution Timeout"
        cur_action_desc = "Run exceeded configured timeout limit."
    elif run.status in ("failed", "stalled"):
        cur_phase = "Repair Terminated"
        cur_action_desc = run.final_summary or "Repair concluded without passing patch."
    elif run.status == "error":
        cur_phase = "Execution Error"
        cur_action_desc = run.final_summary or "Encountered runtime error during repair."
    elif run.status == "cancelled":
        cur_phase = "Repair Cancelled"
        cur_action_desc = "Repair was cancelled by user."

    # Compute pipeline nodes for the current iteration
    cur_iter_num = max(run.current_iteration, 1)
    ev_types_cur_iter = {
        ev.event_type for ev in events
        if (ev.iteration_number == cur_iter_num or (ev.iteration_number == 0 and cur_iter_num == 1))
    }

    _FAIL_STATUSES = (
        "failed", "stalled", "error", "cancelled",
        "test_error", "timeout", "reviewer_rejected", "partially_repaired",
    )

    def _get_node_status(node_name: str, start_tag: str, complete_tag: str) -> str:
        if complete_tag in ev_types_cur_iter:
            return "completed"
        if start_tag in ev_types_cur_iter:
            if run.status in _FAIL_STATUSES and cur_node == node_name:
                return "failed"
            return "running"
        if run.status in ("passed", "already_passing"):
            return "completed"
        if (
            run.status in _FAIL_STATUSES
            and "TEST_COMPLETED" in ev_types_cur_iter
            and node_name == "reviewer"
        ):
            return "skipped"
        return "pending"


    cur_iter_obj = next(
        (it for it in iterations if it.iteration_number == cur_iter_num),
        latest_it,
    )
    iter_timings = dict((cur_iter_obj.stage_timings or {}) if cur_iter_obj else {})
    if "initial_test" not in iter_timings and iterations and isinstance(iterations[0].stage_timings, dict):
        if "initial_test" in iterations[0].stage_timings:
            iter_timings["initial_test"] = iterations[0].stage_timings["initial_test"]
    iter_tokens = dict((cur_iter_obj.token_usage or {}) if cur_iter_obj else {})

    for ev in events:
        if ev.iteration_number in (cur_iter_num, 0) and isinstance(ev.payload, dict):
            ev_node = ev.payload.get("node")
            if ev_node and ev.event_type.endswith("_COMPLETED"):
                stage_key = "pytest" if ev_node == "test" else ev_node
                if stage_key not in iter_timings and isinstance(ev.payload.get("duration"), int | float):
                    iter_timings[stage_key] = round(float(ev.payload["duration"]), 3)
                if stage_key not in iter_tokens and isinstance(ev.payload.get("token_usage"), dict):
                    iter_tokens[stage_key] = ev.payload["token_usage"]

    pipeline_nodes = [
        {
            "node": "initial_test",
            "name": "Repository Assessment",
            "agent": "Test Agent",
            "status": _get_node_status(
                "initial_test", "INITIAL_TEST_STARTED", "INITIAL_TEST_COMPLETED"
            ),
            "duration_seconds": iter_timings.get("initial_test"),
        },
        {
            "node": "architect",
            "name": "Root Cause Analysis",
            "agent": "Architect Agent",
            "status": _get_node_status(
                "architect", "ARCHITECT_STARTED", "ARCHITECT_COMPLETED"
            ),
            "duration_seconds": iter_timings.get("architect"),
            "token_usage": iter_tokens.get("architect"),
        },
        {
            "node": "coder",
            "name": "Code Repair & Patch",
            "agent": "Coder Agent",
            "status": _get_node_status(
                "coder", "CODER_STARTED", "CODER_COMPLETED"
            ),
            "duration_seconds": iter_timings.get("coder"),
            "token_usage": iter_tokens.get("coder"),
        },
        {
            "node": "test",
            "name": "Test & Validation",
            "agent": "Test Agent",
            "status": _get_node_status(
                "test", "TEST_STARTED", "TEST_COMPLETED"
            ),
            "duration_seconds": iter_timings.get("pytest") if iter_timings.get("pytest") is not None else iter_timings.get("test"),
        },
        {
            "node": "reviewer",
            "name": "Reviewer Audit Gate",
            "agent": "Reviewer Agent",
            "status": _get_node_status(
                "reviewer", "REVIEWER_STARTED", "REVIEWER_COMPLETED"
            ),
            "duration_seconds": iter_timings.get("reviewer"),
            "token_usage": iter_tokens.get("reviewer"),
        },
    ]

    # Iteration summary list
    iterations_summary = []
    files_changed_set: set[str] = set()
    for it in iterations:
        t_pass = it.tests_passed
        t_fail = it.tests_failed
        it_appr = it.approved
        it_status = "running"
        if it_appr is True and (t_fail == 0):
            it_status = "passed"
        elif t_fail is not None and (t_fail > 0 or it_appr is False):
            it_status = "failed"

        # Check code changes in this iteration
        if it.code_changes and isinstance(it.code_changes, list):
            for c in it.code_changes:
                if isinstance(c, dict) and c.get("file_path"):
                    files_changed_set.add(c["file_path"])

        iterations_summary.append({
            "iteration_number": it.iteration_number,
            "status": it_status,
            "tests_passed": t_pass,
            "tests_failed": t_fail,
            "approved": it_appr,
            "duration_seconds": it.duration_seconds,
            "stage_timings": it.stage_timings,
            "token_usage": it.token_usage,
        })

    # Test execution stats from latest available iteration
    tres_dict = (latest_it.test_results or {}) if latest_it else {}
    if latest_it and latest_it.tests_passed is not None:
        t_pass_val = latest_it.tests_passed
    else:
        t_pass_val = tres_dict.get("passed", 0)

    if latest_it and latest_it.tests_failed is not None:
        t_fail_val = latest_it.tests_failed
    else:
        t_fail_val = tres_dict.get("failed", 0)

    t_skip_val = tres_dict.get("skipped", 0)
    t_total_val = t_pass_val + t_fail_val + t_skip_val
    t_exec_val = t_pass_val + t_fail_val
    t_cov_val = round((t_pass_val / t_total_val) * 100, 1) if t_total_val > 0 else 0.0

    # Calculate real progress percentage
    max_its = max(run.max_iterations, 1)
    completed_nodes_in_cur = sum(1 for n in pipeline_nodes if n["status"] == "completed")
    if run.status in ("passed", "already_passing"):
        prog_pct = 100
    elif run.status in ("failed", "stalled", "error", "cancelled", "test_error", "timeout", "reviewer_rejected", "partially_repaired"):
        total_steps = max_its * 4
        done_steps = (max(run.current_iteration, 1) - 1) * 4 + completed_nodes_in_cur
        prog_pct = min(90, max(5, int((done_steps / total_steps) * 100)))
    else:
        total_steps = max_its * 4
        active_step = (max(run.current_iteration, 1) - 1) * 4 + completed_nodes_in_cur
        prog_pct = min(95, max(5, int((active_step / total_steps) * 100)))

    # Elapsed duration
    elapsed_sec = 0.0
    if run.started_at:
        end_time = run.finished_at or datetime.now(timezone.utc)
        if run.started_at.tzinfo is None:
            st_time = run.started_at.replace(tzinfo=timezone.utc)
        else:
            st_time = run.started_at
        if end_time.tzinfo is None:
            end_time = end_time.replace(tzinfo=timezone.utc)
        elapsed_sec = round((end_time - st_time).total_seconds(), 1)

    # Timeline list
    timeline = []
    for ev in events:
        ev_pl = ev.payload or {}
        ts_str = ev.created_at.strftime("%H:%M:%S") if ev.created_at else ""
        msg = (
            ev_pl.get("description")
            or ev_pl.get("summary")
            or ev.event_type.replace("_", " ").title()
        )
        timeline.append({
            "timestamp": ts_str,
            "created_at": ev.created_at.isoformat() if ev.created_at else None,
            "agent": ev_pl.get("agent", ev.agent.replace("_", " ").title() + " Agent"),
            "event_type": ev.event_type,
            "message": msg,
            "iteration": ev.iteration_number,
            "duration_seconds": ev_pl.get("duration"),
            "token_usage": ev_pl.get("token_usage"),
        })

    p_name = run.project.name if run.project else "Python Project"
    f_analyzed = run.project.file_count if run.project else 0

    return {
        "run_id": run.id,
        "project_id": run.project_id,
        "project_name": p_name,
        "status": run.status,
        "current_node": cur_node,
        "current_agent": cur_agent,
        "current_phase": cur_phase,
        "current_action": {
            "agent": cur_agent,
            "node": cur_node,
            "description": cur_action_desc,
            "file": cur_file,
        },
        "iteration": run.current_iteration,
        "current_iteration": run.current_iteration,
        "max_iterations": run.max_iterations,
        "progress_percent": prog_pct,
        "pipeline_nodes": pipeline_nodes,
        "iterations_summary": iterations_summary,
        "tests": {
            "total": t_total_val,
            "executed": t_exec_val,
            "passed": t_pass_val,
            "failed": t_fail_val,
            "skipped": t_skip_val,
            "coverage_percent": t_cov_val,
        },
        "files": {
            "analyzed": f_analyzed,
            "changed": len(files_changed_set),
            "changed_files": sorted(files_changed_set),
        },
        "timeline": timeline,
        "tests_passed": tests_passed,
        "review_approved": review_approved,
        "final_summary": run.final_summary,
        "custom_instructions": run.custom_instructions,
        "token_usage": _aggregate_run_token_usage(iterations),
        "dependencies": _resolve_run_dependencies(run),
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "finished_at": run.finished_at.isoformat() if run.finished_at else None,
        "elapsed_seconds": elapsed_sec,
    }


def _open_stream_db(request: Request) -> Session:
    """Resolve the DB session respecting FastAPI dependency overrides and app factories."""
    db_override = getattr(request.app, "dependency_overrides", {}).get(get_db)
    if db_override:
        try:
            return next(db_override())
        except Exception:
            pass
    session_factory = getattr(getattr(request.app, "state", None), "db_session_factory", SessionLocal)
    return session_factory()


@router.get(
    "/{run_id}/stream",
    summary="Stream live run status, agent transitions, and events via Server-Sent Events",
)
async def stream_run_status(
    run_id: str,
    request: Request,
    current_user: User | None = Depends(get_optional_current_user),
):
    """
    Server-Sent Events endpoint streaming real-time status and telemetry
    to the Fixsembly React client.
    """
    check_db = _open_stream_db(request)
    try:
        existing_run = resolve_run(check_db, run_id)
        if existing_run:
            _check_run_access(existing_run, current_user)
    finally:
        check_db.close()

    async def event_generator():
        consecutive_terminal = 0
        last_snapshot_str = None

        while True:
            if await request.is_disconnected():
                break

            db = _open_stream_db(request)
            try:
                run = resolve_run(db, run_id)
                if not run:
                    yield f"event: error\ndata: {json.dumps({'error': f'Run {run_id} not found'})}\n\n"
                    break

                _check_run_access(run, current_user)
                status_data = get_run_status(run.id, db, current_user)
                snapshot_str = json.dumps(status_data)

                # Only emit if status changed or every 2 iterations to reduce network noise
                if snapshot_str != last_snapshot_str:
                    last_snapshot_str = snapshot_str
                    yield f"event: status\ndata: {snapshot_str}\n\n"

                _TERMINAL_STREAM_STATUSES = (
                    "passed", "already_passing", "failed", "stalled",
                    "error", "cancelled", "test_error", "reviewer_rejected",
                    "timeout", "partially_repaired",
                )
                if status_data.get("status") in _TERMINAL_STREAM_STATUSES:
                    consecutive_terminal += 1
                    if consecutive_terminal >= 2:
                        yield f"event: complete\ndata: {json.dumps({'status': status_data.get('status')})}\n\n"
                        break
            except Exception as exc:
                yield f"event: error\ndata: {json.dumps({'error': str(exc)})}\n\n"
                break
            finally:
                db.close()

            await asyncio.sleep(1.0)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def _format_run_summary(r: Run) -> dict:
    """Format a Run database model into a summary dictionary."""
    dur = None
    if r.started_at and r.finished_at:
        dur = round((r.finished_at - r.started_at).total_seconds(), 2)
    elif r.iterations:
        iter_durs = [it.duration_seconds for it in r.iterations if it.duration_seconds is not None]
        if iter_durs:
            dur = round(sum(iter_durs), 2)

    # Find latest iteration metrics
    t_passed = None
    t_failed = None
    r_approved = None
    if r.iterations:
        sorted_its = sorted(r.iterations, key=lambda it: it.iteration_number)
        latest = sorted_its[-1]
        t_passed = latest.tests_passed
        t_failed = latest.tests_failed
        if t_passed is None and latest.test_results:
            t_passed = latest.test_results.get("passed")
            t_failed = latest.test_results.get("failed")
        if latest.review_result:
            r_approved = latest.review_result.get("approved")
        elif latest.approved is not None:
            r_approved = latest.approved

    if r.status in ("passed", "already_passing") and r_approved is None:
        r_approved = True

    p_name = r.project.name if r.project else "unknown"

    return {
        "run_id": r.id,
        "project_id": r.project_id,
        "project_name": p_name,
        "status": r.status,
        "current_iteration": r.current_iteration,
        "max_iterations": r.max_iterations,
        "tests_passed": t_passed,
        "tests_failed": t_failed,
        "reviewer_approved": r_approved,
        "duration": dur,
        "created_at": r.created_at.isoformat() if r.created_at else None,
        "started_at": r.started_at.isoformat() if r.started_at else None,
        "finished_at": r.finished_at.isoformat() if r.finished_at else None,
        "final_summary": r.final_summary,
    }


@router.get(
    "",
    summary="List historical repair runs",
)
def list_runs(
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> list[dict]:
    """
    List historical repair runs with status, project metadata, and summary metrics.
    """
    query = db.query(Run)
    if current_user is None:
        query = query.filter(Run.user_id.is_(None))
    elif not current_user.is_superuser:
        query = query.filter(Run.user_id == current_user.id)
    runs = (
        query
        .order_by(Run.created_at.desc())
        .offset(offset)
        .limit(min(limit, 100))
        .all()
    )
    return [_format_run_summary(r) for r in runs]


@router.get(
    "/active",
    summary="List currently active / running repair runs",
)
def list_active_runs(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> list[dict]:
    """
    List currently active (running or pending) repair runs.
    """
    query = db.query(Run).filter(Run.status.in_(("running", "pending")))
    if current_user is None:
        query = query.filter(Run.user_id.is_(None))
    elif not current_user.is_superuser:
        query = query.filter(Run.user_id == current_user.id)
    runs = (
        query
        .order_by(Run.created_at.desc())
        .limit(min(limit, 100))
        .all()
    )
    return [_format_run_summary(r) for r in runs]


@router.get(
    "/history",
    summary="List completed / historical repair runs",
)
def list_history_runs(
    limit: int = 50,
    offset: int = 0,
    status: str | None = None,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> list[dict]:
    """
    List historical repair runs with optional status filtering.
    """
    query = db.query(Run)
    if current_user is None:
        query = query.filter(Run.user_id.is_(None))
    elif not current_user.is_superuser:
        query = query.filter(Run.user_id == current_user.id)
    if status:
        query = query.filter(Run.status == status)
    runs = (
        query.order_by(Run.created_at.desc())
        .offset(offset)
        .limit(min(limit, 100))
        .all()
    )
    return [_format_run_summary(r) for r in runs]


@router.get(
    "/{run_id}",
    response_model=RunResponse,
    summary="Get run status",
)
def get_run(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> RunResponse:
    """Return metadata and status for a run."""
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)
    return RunResponse(
        run_id=run.id,
        project_id=run.project_id,
        status=run.status,
        max_iterations=run.max_iterations,
        current_iteration=run.current_iteration,
        created_at=run.created_at.isoformat(),
        started_at=_dt(run.started_at),
        finished_at=_dt(run.finished_at),
        final_summary=run.final_summary,
        custom_instructions=run.custom_instructions,
    )


@router.get(
    "/{run_id}/results",
    response_model=RunResultsResponse,
    summary="Get detailed run results",
)
def get_run_results(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> RunResultsResponse:
    """Return all iteration results for a run."""
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    # Deduplicate iterations by iteration_number (latest/most populated wins)
    iter_map: dict[int, Iteration] = {}
    for it in run.iterations:
        num = it.iteration_number
        if num not in iter_map:
            iter_map[num] = it
        else:
            curr = iter_map[num]
            # Prefer the record that has architecture_plan or review_result or code_changes
            if (
                (not curr.architecture_plan and it.architecture_plan)
                or (not curr.review_result and it.review_result)
                or (not curr.code_changes and it.code_changes)
            ):
                iter_map[num] = it

    iterations = []
    for it in sorted(iter_map.values(), key=lambda x: x.iteration_number):
        changes = it.code_changes
        coder_obj = changes[0] if (isinstance(changes, list) and changes) else changes
        iterations.append(
            IterationSchema(
                iteration_number=it.iteration_number,
                iteration=it.iteration_number,
                tests_passed=it.tests_passed,
                tests_failed=it.tests_failed,
                approved=it.approved,
                duration_seconds=it.duration_seconds,
                stage_timings=it.stage_timings,
                token_usage=it.token_usage,
                test_results=it.test_results,
                architecture_plan=it.architecture_plan,
                code_changes=it.code_changes,
                review_result=it.review_result,
                architect=it.architecture_plan,
                coder=coder_obj,
                tests=it.test_results,
                reviewer=it.review_result,
            )
        )

    # Compute duration
    dur = None
    if run.started_at and run.finished_at:
        dur = round((run.finished_at - run.started_at).total_seconds(), 2)
    elif iterations:
        dur = round(sum(it.duration_seconds or 0 for it in iterations), 2)

    # Extract termination reason
    term_reason = None
    if run.final_summary and "reason=" in run.final_summary:
        try:
            term_reason = run.final_summary.split("reason=")[1].strip("'\" ")
        except Exception:
            term_reason = None
    if not term_reason:
        if run.status in ("passed", "already_passing"):
            term_reason = "all_tests_passed"
        elif run.status == "partially_repaired":
            term_reason = "partial_repair_max_iterations"
        elif run.status == "reviewer_rejected":
            term_reason = "reviewer_rejected"
        elif run.status == "test_error":
            term_reason = "pytest_execution_error"
        elif run.status == "timeout":
            term_reason = "execution_timeout"
        elif run.status == "cancelled":
            term_reason = "cancelled_by_user"
        elif run.status == "stalled":
            term_reason = "repeated_failure"
        elif run.status == "failed":
            term_reason = "max_iterations_reached"
        elif run.status == "error":
            term_reason = "graph_error"

    latest_it = iterations[-1] if iterations else None
    t_passed = latest_it.tests_passed if latest_it else None
    t_failed = latest_it.tests_failed if latest_it else None
    r_approved = (
        latest_it.approved
        if (latest_it and latest_it.approved is not None)
        else (True if run.status in ("passed", "already_passing") else False)
    )

    return RunResultsResponse(
        run_id=run.id,
        status=run.status,
        iterations=iterations,
        iteration_details=iterations,
        final_summary=run.final_summary,
        tests_passed=t_passed,
        tests_failed=t_failed,
        reviewer_approved=r_approved,
        total_iterations=len(iterations),
        duration=dur,
        termination_reason=term_reason,
        token_usage=_aggregate_run_token_usage(list(iter_map.values())),
        dependencies=_resolve_run_dependencies(run),
    )


@router.get(
    "/{run_id}/download",
    summary="Download the repaired project as a ZIP archive",
    response_class=StreamingResponse,
)
def download_repaired_project(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> StreamingResponse:
    """
    Stream the repaired project workspace as a ZIP archive.

    Security
    --------
    * Only ``status in ('passed', 'already_passing')`` runs may be downloaded.
    * All files are verified to reside inside the run's workspace before
      inclusion (path-traversal guard).
    * Sensitive files and directories (.env, *.db, __pycache__, .git, etc.)
      are explicitly excluded.
    * The archive is built entirely in memory — no temporary files on disk.
    """
    # ── Verify run exists ─────────────────────────────────────────────────────
    run = _get_run_or_404(run_id, db)

    _check_run_access(run, current_user)

    # ── Guard: only completed-successfully runs can be downloaded ─────────────
    _DOWNLOADABLE_STATUSES = {"passed", "already_passing"}
    if run.status == "running":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Repair is still in progress. "
                "Please wait for the run to complete before downloading."
            ),
        )
    if run.status not in _DOWNLOADABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                f"Repaired project is not available because the run did not "
                f"complete successfully (status={run.status!r}). "
                "Only runs with status 'passed' or 'already_passing' can be downloaded."
            ),
        )

    # ── Locate the repaired workspace ─────────────────────────────────────────
    project = db.get(Project, run.project_id)
    if not project:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Project record for run {run_id!r} not found.",
        )

    try:
        workspace = WorkspaceManager.from_id(
            _workspace_id_from_project(project),
            base_dir=settings.workspace_path,
            archive_data=project.archive_data,
        )
        project_path: Path = workspace.get_project_path()
    except WorkspaceError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Repaired workspace not found: {exc}",
        ) from exc

    # Resolve once so all comparisons use canonical absolute paths
    project_root: Path = project_path.resolve()
    workspace_root: Path = workspace.get_workspace_path().resolve()

    if not project_root.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Repaired project directory no longer exists on disk.",
        )

    # ── Build in-memory ZIP ───────────────────────────────────────────────────
    buf = io.BytesIO()
    file_count = 0

    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for abs_path in sorted(project_root.rglob("*")):
            if not abs_path.is_file():
                continue

            # ── Path-traversal guard ──────────────────────────────────────────
            resolved = abs_path.resolve()
            # Must be inside the workspace root (not just the project sub-dir)
            # to defend against any symlink tricks
            try:
                resolved.relative_to(workspace_root)
            except ValueError:
                logger.warning(
                    "Download: skipping %s — resolves outside workspace", abs_path
                )
                continue

            # ── Security exclusion check ──────────────────────────────────────
            if _is_excluded(resolved, project_root):
                logger.debug("Download: excluding %s", resolved.name)
                continue

            # ── Archive name: relative path from project root ─────────────────
            try:
                arcname = str(resolved.relative_to(project_root))
            except ValueError:
                # Shouldn't happen after the guard above, but be defensive
                continue

            zf.write(resolved, arcname)
            file_count += 1

    resolved_id = run.id
    logger.info(
        "Download: created in-memory ZIP for run=%s (%d files, %d bytes)",
        resolved_id, file_count, buf.tell(),
    )

    buf.seek(0)
    filename = f"fixsembly-repaired-{resolved_id}.zip"

    return StreamingResponse(
        content=buf,
        media_type="application/zip",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "X-Fixsembly-Run-Id": resolved_id,
            "X-Fixsembly-File-Count": str(file_count),
        },
    )


def _extract_latest_patch_text(run: Run, iterations: list[Iteration]) -> str | None:
    """Return the latest non-empty unified diff (or patch fallback) for a run."""
    for it in reversed(iterations):
        changes = it.code_changes
        if isinstance(changes, list):
            for c in changes:
                if not isinstance(c, dict):
                    continue
                if c.get("git_diff") and str(c["git_diff"]).strip():
                    return str(c["git_diff"])
                if c.get("change_type") != "none" and c.get("patch") and str(c["patch"]).strip():
                    return str(c["patch"])

    project = run.project
    if project:
        try:
            from backend.tools.git_tools import get_git_diff

            ws = WorkspaceManager.from_id(
                _workspace_id_from_project(project),
                base_dir=settings.workspace_path,
            )
            diff_res = get_git_diff(ws)
            if diff_res.has_changes and diff_res.diff.strip():
                return diff_res.diff
        except Exception:
            pass
    return None


def _build_markdown_report(run: Run, iterations: list[Iteration]) -> str:
    """Render a structured Markdown diagnostic and audit report for a terminal repair run."""
    project_name = run.project.name if run.project else "Python Project"
    dur = None
    if run.started_at and run.finished_at:
        dur = round((run.finished_at - run.started_at).total_seconds(), 2)
    elif iterations:
        durs = [it.duration_seconds for it in iterations if it.duration_seconds is not None]
        if durs:
            dur = round(sum(durs), 2)

    total_tokens = _aggregate_run_token_usage(iterations)
    lines: list[str] = [
        f"# Fixsembly Repair Audit Report — RUN-{run.id[:8].upper()}",
        "",
        f"- **Run ID:** `{run.id}`",
        f"- **Project:** `{project_name}`",
        f"- **Status:** `{run.status}`",
        f"- **Iterations:** `{run.current_iteration} / {run.max_iterations}`",
        f"- **Duration:** `{dur}s`" if dur is not None else "- **Duration:** `—`",
    ]
    if total_tokens:
        lines.append(
            f"- **Total Tokens:** `{total_tokens['total_tokens']:,}` "
            f"(prompt: `{total_tokens['prompt_tokens']:,}`, completion: `{total_tokens['completion_tokens']:,}`)"
        )
    if run.custom_instructions:
        lines.append(f"- **Repair Hints / Constraints:** {run.custom_instructions}")
    if dep_info := _resolve_run_dependencies(run):
        lines.append(
            f"- **Isolated Dependencies:** `{dep_info['status']}` "
            f"({', '.join(dep_info['manifests'])}; {len(dep_info['dependencies'])} package(s))"
        )
    if run.final_summary:
        lines.append(f"- **Summary:** {run.final_summary}")

    lines.extend(["", "---", ""])

    if not iterations:
        lines.append("_No iteration records available for this run._")
        return "\n".join(lines) + "\n"

    for it in iterations:
        lines.append(f"## Iteration {it.iteration_number:02d}")
        lines.append("")
        if it.tests_passed is not None or it.tests_failed is not None:
            lines.append(
                f"- **Pytest Metrics:** `{it.tests_passed or 0}` passed, `{it.tests_failed or 0}` failed"
            )
        if it.stage_timings:
            timing_parts = [f"{k}: `{v:.2f}s`" for k, v in it.stage_timings.items() if isinstance(v, int | float)]
            if timing_parts:
                lines.append(f"- **Stage Timings:** {', '.join(timing_parts)}")
        if isinstance(it.token_usage, dict) and isinstance(it.token_usage.get("total"), dict):
            tot = it.token_usage["total"]
            lines.append(f"- **Iteration Tokens:** `{tot.get('total_tokens', 0):,}`")
        lines.append("")

        if isinstance(it.architecture_plan, dict):
            plan = it.architecture_plan
            lines.append("### Architect Strategy")
            if plan.get("summary"):
                lines.append(str(plan["summary"]))
            if plan.get("relevant_files"):
                lines.append(f"- **Target Files:** {', '.join(f'`{f}`' for f in plan['relevant_files'])}")
            if plan.get("suspected_issues"):
                lines.append(f"- **Suspected Issues:** {', '.join(str(x) for x in plan['suspected_issues'])}")
            lines.append("")

        changes = it.code_changes if isinstance(it.code_changes, list) else []
        if changes:
            lines.append("### Code Modifications")
            for c in changes:
                if not isinstance(c, dict):
                    continue
                lines.append(f"- **File:** `{c.get('file_path', 'unknown')}` (`{c.get('change_type', 'write')}`)")
                if c.get("explanation"):
                    lines.append(f"- **Explanation:** {c['explanation']}")
                diff_body = c.get("git_diff") or c.get("patch") or ""
                if str(diff_body).strip():
                    lines.extend(["", "```diff", str(diff_body).rstrip(), "```"])
            lines.append("")

        if isinstance(it.review_result, dict):
            rev = it.review_result
            lines.append("### Reviewer Audit Gate")
            verdict = "APPROVED" if rev.get("approved") else "REJECTED"
            lines.append(
                f"- **Verdict:** `{verdict}` · **Root Cause Fixed:** `{rev.get('root_cause_fixed')}` "
                f"· **Regression Risk:** `{rev.get('regression_risk', 'unknown')}`"
            )
            if rev.get("reasoning"):
                lines.append(f"- **Reasoning:** {rev['reasoning']}")
            if rev.get("recommendation"):
                lines.append(f"- **Recommendation:** {rev['recommendation']}")
            if isinstance(rev.get("issues"), list) and rev["issues"]:
                lines.append("- **Flagged Issues:**")
                for iss in rev["issues"]:
                    lines.append(f"  - {iss}")
            lines.append("")

        if isinstance(it.test_results, dict) and str(it.test_results.get("stdout") or "").strip():
            stdout_tail = str(it.test_results["stdout"]).strip()[-4000:]
            lines.extend(["### Pytest Output", "```text", stdout_tail, "```", ""])

    return "\n".join(lines).rstrip() + "\n"


@router.get(
    "/{run_id}/patch",
    summary="Export the synthesized diff patch for any terminal run",
)
def download_run_patch(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> Response:
    """Export unified diff patch text for passed, partial, failed, or rejected terminal runs."""
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    if run.status in {"running", "pending"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Patch export is unavailable while the repair run is still active.",
        )

    iterations = (
        db.query(Iteration)
        .filter(Iteration.run_id == run.id)
        .order_by(Iteration.iteration_number.asc())
        .all()
    )
    patch_text = _extract_latest_patch_text(run, iterations)
    if not patch_text:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No code patch was synthesized during this repair run.",
        )

    return Response(
        content=patch_text,
        media_type="text/x-diff; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="fixsembly-patch-{run.id}.diff"',
            "X-Fixsembly-Run-Id": run.id,
        },
    )


@router.get(
    "/{run_id}/report",
    summary="Export a Markdown repair audit report for any terminal run",
)
def download_run_report(
    run_id: str,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_current_user),
) -> Response:
    """Export a full Markdown engineering report covering diagnostics, diffs, timings, and audit."""
    run = _get_run_or_404(run_id, db)
    _check_run_access(run, current_user)

    if run.status in {"running", "pending"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Markdown report export is unavailable while the repair run is still active.",
        )

    iterations = (
        db.query(Iteration)
        .filter(Iteration.run_id == run.id)
        .order_by(Iteration.iteration_number.asc())
        .all()
    )
    report_md = _build_markdown_report(run, iterations)

    return Response(
        content=report_md,
        media_type="text/markdown; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="fixsembly-report-{run.id}.md"',
            "X-Fixsembly-Run-Id": run.id,
        },
    )


# ── Utility ───────────────────────────────────────────────────────────────────

def _workspace_id_from_project(project: Project) -> str:
    """Extract the UUID from the stored workspace path ``run_<uuid>``."""
    ws_path = Path(project.workspace_path)
    folder = ws_path.name  # e.g. "run_<uuid>"
    return folder.removeprefix("run_")


def _resolve_run_dependencies(run: Run) -> dict | None:
    """Return workspace dependency resolution metadata when a run declares manifests."""
    project = run.project
    if not project or not project.workspace_path:
        return None
    try:
        ws = WorkspaceManager.from_id(
            _workspace_id_from_project(project),
            base_dir=settings.workspace_path,
        )
        return get_workspace_dependency_status(ws.get_project_path())
    except Exception:
        return None
