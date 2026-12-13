"""Standalone worker for durable Fixsembly baseline and repair jobs.

Run with: python -m backend.worker
The worker must share WORKSPACE_BASE_DIR with the API and must use an isolated
execution backend for production. It never enables local host execution in prod.
"""
from __future__ import annotations

import logging
import os
import socket
import threading
import time
from datetime import datetime, timezone

from sqlalchemy import update

from backend.core.config import settings
from backend.core.logging import setup_logging
from backend.database.init_db import init_db
from backend.database.models import Event, Iteration, Project, Run
from backend.database.session import SessionLocal
from backend.execution import get_execution_backend
from backend.execution.workspace import WorkspaceManager
from backend.jobs import claim_next_job, complete_job, fail_job, heartbeat_worker
from backend.llm.factory import get_llm_provider

logger = logging.getLogger("fixsembly.worker")


def _run_graph(db, run: Run, project: Project, workspace: WorkspaceManager) -> None:
    """Run the LangGraph workflow in this worker process."""
    from backend.api.runs import _emit_event
    from backend.graph.graph import run_repair_workflow

    # Refresh in case the user cancelled after the caller loaded the run.
    db.refresh(run)
    if run.status == "cancelled":
        return

    has_init_event = (
        db.query(Event)
        .filter(Event.run_id == run.id, Event.event_type == "INITIAL_TEST_COMPLETED")
        .first()
    )
    if not has_init_event:
        baseline = (
            db.query(Iteration)
            .filter(Iteration.run_id == run.id, Iteration.iteration_number == 1)
            .first()
        )
        test_data = (baseline.test_results or {}) if baseline else {}
        passed = int(test_data.get("passed", baseline.tests_passed or 0) if baseline else 0)
        failed = int(test_data.get("failed", baseline.tests_failed or 0) if baseline else 0)
        exit_code = int(test_data.get("exit_code", 1 if failed else 0))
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
                    f"Initial assessment completed: {passed} passed, {failed} failed "
                    f"(Pytest exit code {exit_code})."
                ),
                "exit_code": exit_code,
                "passed": passed,
                "failed": failed,
                "duration": test_data.get("duration", 0.0),
            },
            iteration=0,
        )

    started_at = datetime.now(timezone.utc)
    result = db.execute(
        update(Run)
        .where(Run.id == run.id, Run.status != "cancelled")
        .values(status="running", started_at=started_at, finished_at=None, final_summary=None)
    )
    db.commit()
    if result.rowcount != 1:
        db.refresh(run)
        return
    db.refresh(run)

    run_repair_workflow(
        run_id=run.id,
        workspace_id=workspace.workspace_id,
        project_path=str(workspace.get_project_path()),
        llm_provider=get_llm_provider(),
        db=db,
        max_iterations=run.max_iterations,
        custom_instructions=run.custom_instructions,
    )


def _process_baseline(run_id: str) -> None:
    from backend.api.runs import _execute_baseline_run

    with SessionLocal() as db:
        run = db.get(Run, run_id)
        if run is None or run.status == "cancelled":
            return

        project = db.get(Project, run.project_id)
        if project is None:
            raise RuntimeError(f"Project for run {run_id} no longer exists")

        run, result, workspace = _execute_baseline_run(
            project=project,
            max_iterations=run.max_iterations,
            custom_instructions=run.custom_instructions,
            user_id=run.user_id,
            guest_id=run.guest_id,
            db=db,
            run_record=run,
        )
        db.refresh(run)

        should_repair = bool(run.repair_requested) and not result.success

        if should_repair and run.status != "cancelled":
            logger.info("Baseline failed; starting requested repair graph for run %s", run_id)
            # Keep repair_requested durable until the graph finishes. If this worker
            # crashes mid-repair, the lease retry must not silently skip the repair.
            _run_graph(db, run, project, workspace)

        db.refresh(run)
        run.repair_requested = False
        db.commit()


def _process_repair(run_id: str) -> None:
    with SessionLocal() as db:
        run = db.get(Run, run_id)
        if run is None or run.status == "cancelled":
            return
        project = db.get(Project, run.project_id)
        if project is None:
            raise RuntimeError(f"Project for run {run_id} no longer exists")

        if run.status in {"passed", "already_passing"}:
            logger.info("Skipping repair for already-passing run %s", run_id)
            return

        from backend.api.runs import _workspace_id_from_project

        workspace = WorkspaceManager.from_id(
            _workspace_id_from_project(project),
            base_dir=settings.workspace_path,
            archive_data=project.archive_data,
        )
        _run_graph(db, run, project, workspace)


def process_job(job_id: str, worker_id: str) -> None:
    """Execute a claimed job and persist completion/retry state for its owner."""
    with SessionLocal() as db:
        from backend.database.models import BackgroundJob

        job = db.get(BackgroundJob, job_id)
        if job is None or job.status != "running" or job.locked_by != worker_id:
            return
        run_id = job.run_id
        job_type = job.job_type

    try:
        if job_type == "baseline":
            _process_baseline(run_id)
        elif job_type == "repair":
            _process_repair(run_id)
        else:
            raise ValueError(f"Unsupported job type {job_type!r}")
    except Exception as exc:
        logger.exception("Job %s (%s) failed", job_id, job_type)
        with SessionLocal() as db:
            permanently_failed = fail_job(db, job_id, exc, worker_id=worker_id)
        if permanently_failed:
            logger.error("Job %s exhausted retries", job_id)
        return

    with SessionLocal() as db:
        completed = complete_job(db, job_id, worker_id=worker_id)
    if completed:
        logger.info("Job %s (%s) completed", job_id, job_type)
    else:
        logger.warning("Worker %s lost ownership of job %s before completion", worker_id, job_id)


def _heartbeat_during_job(worker_id: str, job_id: str, stop_event: threading.Event) -> None:
    """Keep the API's worker-readiness signal fresh during long LLM workflows."""
    while not stop_event.wait(20):
        try:
            with SessionLocal() as db:
                heartbeat_worker(db, worker_id, active_job_id=job_id)
        except Exception:
            logger.exception("Could not persist worker heartbeat")


def run_worker() -> None:
    setup_logging()
    if not settings.worker_queue_enabled:
        raise RuntimeError("WORKER_QUEUE_ENABLED must be true to start the worker")
    if not settings.database_url.startswith(("postgres://", "postgresql://", "postgresql+")):
        raise RuntimeError("The durable worker queue requires PostgreSQL.")
    if settings.is_production and settings.execution_backend != "docker":
        raise RuntimeError(
            "Production workers require EXECUTION_BACKEND=docker. "
            "Local host execution is not permitted."
        )

    init_db()

    # Fail at startup rather than accepting work the worker cannot safely execute.
    get_execution_backend()
    if settings.is_production:
        settings.validate_production_llm_config()

    worker_id = f"{socket.gethostname()}-{os.getpid()}"
    logger.info(
        "Fixsembly worker started (id=%s, backend=%s, poll=%.2fs)",
        worker_id,
        settings.execution_backend,
        settings.worker_poll_seconds,
    )

    while True:
        try:
            with SessionLocal() as db:
                heartbeat_worker(db, worker_id)
                job_id = claim_next_job(
                    db,
                    worker_id=worker_id,
                    lease_minutes=settings.worker_lease_minutes,
                )
                if job_id:
                    heartbeat_worker(db, worker_id, active_job_id=job_id)
            if job_id:
                stop_heartbeat = threading.Event()
                heartbeat_thread = threading.Thread(
                    target=_heartbeat_during_job,
                    args=(worker_id, job_id, stop_heartbeat),
                    daemon=True,
                )
                heartbeat_thread.start()
                try:
                    process_job(job_id, worker_id)
                finally:
                    stop_heartbeat.set()
                    heartbeat_thread.join(timeout=2)
                    with SessionLocal() as db:
                        heartbeat_worker(db, worker_id)
            else:
                time.sleep(settings.worker_poll_seconds)
        except KeyboardInterrupt:
            logger.info("Worker shutdown requested")
            return
        except Exception:
            logger.exception("Worker polling loop failed")
            time.sleep(settings.worker_poll_seconds)


if __name__ == "__main__":
    run_worker()
