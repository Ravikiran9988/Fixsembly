"""Tests for durable queue primitives and worker liveness."""
from __future__ import annotations

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database.models import Base, Project, Run
from backend.jobs import (
    claim_next_job,
    complete_job,
    enqueue_job,
    fail_job,
    heartbeat_worker,
    worker_is_available,
)


def _session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)
    return engine, factory()


def _seed_run(db):
    project = Project(
        id="project-1",
        name="sample",
        original_filename="sample.zip",
        workspace_path="/tmp/workspaces/run_test",
        file_count=1,
        size_bytes=10,
        archive_data=b"zip",
    )
    db.add(project)
    db.flush()
    run = Run(id="run-1", project_id=project.id, status="pending", max_iterations=2)
    db.add(run)
    db.commit()
    return run


def test_enqueue_is_idempotent_for_an_active_run_job():
    engine, db = _session()
    try:
        _seed_run(db)
        first = enqueue_job(db, run_id="run-1", job_type="baseline")
        second = enqueue_job(db, run_id="run-1", job_type="baseline")
        db.commit()

        assert first.id == second.id
        assert first.status == "queued"
        assert db.query(type(first)).count() == 1
    finally:
        db.close()
        engine.dispose()


def test_worker_claims_oldest_job_once():
    engine, db = _session()
    try:
        _seed_run(db)
        queued = enqueue_job(db, run_id="run-1", job_type="baseline")
        db.commit()

        claimed_id = claim_next_job(db, worker_id="worker-a")
        assert claimed_id == queued.id
        assert claim_next_job(db, worker_id="worker-b") is None

        refreshed = db.get(type(queued), queued.id)
        assert refreshed.status == "running"
        assert refreshed.attempts == 1
        assert refreshed.locked_by == "worker-a"
    finally:
        db.close()
        engine.dispose()


def test_active_worker_heartbeat_renews_its_job_lease():
    engine, db = _session()
    try:
        _seed_run(db)
        job = enqueue_job(db, run_id="run-1", job_type="baseline")
        db.commit()
        job_id = claim_next_job(db, worker_id="worker-a")
        claimed = db.get(type(job), job_id)
        original_lease = claimed.locked_at

        heartbeat_worker(db, "worker-a", active_job_id=job_id)

        refreshed = db.get(type(job), job_id)
        assert refreshed.locked_by == "worker-a"
        assert refreshed.locked_at > original_lease
        assert refreshed.status == "running"

        renewed_lease = refreshed.locked_at
        heartbeat_worker(db, "worker-b", active_job_id=job_id)
        assert refreshed.locked_by == "worker-a"
        assert refreshed.locked_at == renewed_lease
    finally:
        db.close()
        engine.dispose()


def test_worker_heartbeat_is_visible_to_api_readiness():
    engine, db = _session()
    try:
        assert worker_is_available(db) is False
        heartbeat_worker(db, "worker-a")
        assert worker_is_available(db) is True
    finally:
        db.close()
        engine.dispose()



def test_stale_worker_cannot_complete_or_fail_reclaimed_job():
    engine, db = _session()
    try:
        _seed_run(db)
        queued = enqueue_job(db, run_id="run-1", job_type="baseline")
        db.commit()
        job_id = claim_next_job(db, worker_id="worker-a")
        assert job_id == queued.id

        assert complete_job(db, job_id, worker_id="worker-b") is False
        assert fail_job(db, job_id, "late failure", worker_id="worker-b") is False

        db.expire_all()
        still_owned = db.get(type(queued), job_id)
        assert still_owned.status == "running"
        assert still_owned.locked_by == "worker-a"

        assert complete_job(db, job_id, worker_id="worker-a") is True
        db.expire_all()
        assert db.get(type(queued), job_id).status == "completed"
    finally:
        db.close()
        engine.dispose()


def test_job_failure_can_only_be_recorded_by_claiming_worker():
    engine, db = _session()
    try:
        _seed_run(db)
        queued = enqueue_job(db, run_id="run-1", job_type="baseline")
        db.commit()
        job_id = claim_next_job(db, worker_id="worker-a")
        assert job_id == queued.id

        assert fail_job(db, job_id, "late failure", worker_id="worker-b") is False
        db.expire_all()
        still_running = db.get(type(queued), job_id)
        assert still_running.status == "running"
        assert still_running.locked_by == "worker-a"

        assert fail_job(db, job_id, "transient error", worker_id="worker-a") is False
        db.expire_all()
        retry = db.get(type(queued), job_id)
        assert retry.status == "queued"
        assert retry.locked_by is None
        assert retry.last_error == "transient error"
    finally:
        db.close()
        engine.dispose()
