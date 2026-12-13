"""PostgreSQL-backed durable queue primitives for repair jobs.

Jobs are committed in the same database as run state. PostgreSQL workers claim
jobs with SELECT ... FOR UPDATE SKIP LOCKED, so multiple worker processes do not
execute the same queued item concurrently.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy.orm import Session

from backend.database.models import BackgroundJob, Run, WorkerHeartbeat

ACTIVE_JOB_STATES = ("queued", "running")


def enqueue_job(
    db: Session,
    *,
    run_id: str,
    job_type: str,
    payload: dict | None = None,
    max_attempts: int = 3,
) -> BackgroundJob:
    """Enqueue one job per run/type while an equivalent job is active."""
    if job_type not in {"baseline", "repair"}:
        raise ValueError(f"Unsupported background job type: {job_type!r}")

    existing = (
        db.query(BackgroundJob)
        .filter(
            BackgroundJob.run_id == run_id,
            BackgroundJob.job_type == job_type,
            BackgroundJob.status.in_(ACTIVE_JOB_STATES),
        )
        .order_by(BackgroundJob.created_at.desc())
        .first()
    )
    if existing:
        return existing

    job = BackgroundJob(
        run_id=run_id,
        job_type=job_type,
        status="queued",
        payload=payload or {},
        max_attempts=max_attempts,
        available_at=datetime.now(timezone.utc),
    )
    db.add(job)
    db.flush()
    return job


def claim_next_job(
    db: Session,
    *,
    worker_id: str | None = None,
    lease_minutes: int = 15,
) -> str | None:
    """Reclaim expired leases and atomically claim the oldest available job."""
    now = datetime.now(timezone.utc)
    lease_cutoff = now - timedelta(minutes=lease_minutes)

    expired = (
        db.query(BackgroundJob)
        .filter(
            BackgroundJob.status == "running",
            BackgroundJob.locked_at.is_not(None),
            BackgroundJob.locked_at < lease_cutoff,
        )
        .with_for_update(skip_locked=True)
        .all()
    )
    for job in expired:
        job.locked_at = None
        job.locked_by = None
        job.last_error = job.last_error or "Worker lease expired before completion"
        if job.attempts >= job.max_attempts:
            job.status = "failed"
            run = db.get(Run, job.run_id)
            if run and run.status in {"pending", "running"}:
                run.status = "error"
                run.finished_at = now
                run.final_summary = "Background worker lease expired; retry limit reached."
        else:
            job.status = "queued"
            job.available_at = now

    job = (
        db.query(BackgroundJob)
        .filter(
            BackgroundJob.status == "queued",
            BackgroundJob.available_at <= now,
        )
        .order_by(BackgroundJob.created_at.asc(), BackgroundJob.id.asc())
        .with_for_update(skip_locked=True)
        .first()
    )
    if job is None:
        db.commit()
        return None

    job.status = "running"
    job.attempts += 1
    job.locked_at = now
    job.locked_by = worker_id or f"worker-{uuid4().hex[:12]}"
    job.updated_at = now
    db.commit()
    return job.id


def heartbeat_worker(db: Session, worker_id: str, active_job_id: str | None = None) -> None:
    """Record a worker heartbeat for readiness checks and queue observability."""
    now = datetime.now(timezone.utc)
    heartbeat = db.get(WorkerHeartbeat, worker_id)
    if heartbeat is None:
        heartbeat = WorkerHeartbeat(worker_id=worker_id, last_seen_at=now)
        db.add(heartbeat)
    heartbeat.last_seen_at = now
    heartbeat.active_job_id = active_job_id
    heartbeat.updated_at = now

    # Renew the active job lease only when this worker still owns the claim.
    # A stale worker must never be able to extend a job reclaimed by another worker.
    if active_job_id:
        job = db.get(BackgroundJob, active_job_id)
        if job and job.status == "running" and job.locked_by == worker_id:
            job.locked_at = now
            job.updated_at = now

    db.commit()


def worker_is_available(db: Session, *, stale_after_seconds: int = 90) -> bool:
    """Return whether at least one worker has checked in recently."""
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=stale_after_seconds)
    return (
        db.query(WorkerHeartbeat.worker_id)
        .filter(WorkerHeartbeat.last_seen_at >= cutoff)
        .first()
        is not None
    )


def complete_job(
    db: Session,
    job_id: str,
    *,
    worker_id: str | None = None,
) -> bool:
    """Complete a job only while this worker still owns its active lease."""
    job = (
        db.query(BackgroundJob)
        .filter(BackgroundJob.id == job_id)
        .with_for_update()
        .first()
    )
    if job is None or job.status != "running":
        db.rollback()
        return False
    if worker_id is not None and job.locked_by != worker_id:
        db.rollback()
        return False

    job.status = "completed"
    job.locked_at = None
    job.locked_by = None
    job.last_error = None
    job.updated_at = datetime.now(timezone.utc)
    db.commit()
    return True


def fail_job(
    db: Session,
    job_id: str,
    error: Exception | str,
    *,
    worker_id: str | None = None,
) -> bool:
    """Schedule a bounded retry; return True only when the owned job is terminal."""
    job = (
        db.query(BackgroundJob)
        .filter(BackgroundJob.id == job_id)
        .with_for_update()
        .first()
    )
    if job is None or job.status != "running":
        db.rollback()
        return False
    if worker_id is not None and job.locked_by != worker_id:
        db.rollback()
        return False

    now = datetime.now(timezone.utc)
    job.last_error = str(error)[:4000]
    job.locked_at = None
    job.locked_by = None
    job.updated_at = now

    permanently_failed = job.attempts >= job.max_attempts
    if permanently_failed:
        job.status = "failed"
        run = db.get(Run, job.run_id)
        if run and run.status in {"pending", "running"}:
            run.status = "error"
            run.finished_at = now
            run.final_summary = "Background job failed after the configured retry limit."
    else:
        job.status = "queued"
        job.available_at = now + timedelta(seconds=min(60, 5 * (2 ** (job.attempts - 1))))

    db.commit()
    return permanently_failed
