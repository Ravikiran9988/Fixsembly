"""
/health  – liveness + readiness probe.

Returns application version, current UTC timestamp, and database
connectivity status so infrastructure (and the Streamlit frontend) can
confirm all three tiers are up.
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.core.config import settings
from backend.database.session import get_db
from backend.jobs import worker_is_available

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    timestamp: str
    database: str
    llm_provider: str
    execution_backend: str
    execution_ready: bool
    execution_message: str
    worker_ready: bool


@router.get("/health", response_model=HealthResponse, summary="Health check")
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """
    Liveness and readiness probe.

    - **status**: ``ok`` when all subsystems are healthy.
    - **database**: ``connected`` or an error message.
    """
    db_status = "connected"
    try:
        db.execute(text("SELECT 1"))
    except Exception:  # noqa: BLE001
        logger.exception("Health check could not reach the configured database")
        db.rollback()
        db_status = "unavailable"

    overall = "ok" if db_status == "connected" else "degraded"
    execution_backend = (
        "docker" if settings.execution_backend == "docker" or settings.use_docker_sandbox
        else "local"
    )
    worker_ready = (
        db_status == "connected"
        and settings.worker_queue_enabled
        and worker_is_available(db)
    )
    execution_ready = (
        not settings.is_production
        or (settings.worker_queue_enabled and worker_ready)
    )
    if settings.worker_queue_enabled and worker_ready:
        execution_message = "Durable worker queue is enabled and at least one worker is online."
    elif settings.worker_queue_enabled:
        execution_message = "Worker queue is enabled but no worker heartbeat has been seen recently."
    elif settings.is_production and execution_backend == "local":
        execution_message = "Repair execution is disabled in production until an isolated worker is configured."
    else:
        execution_message = "Configured execution backend. Docker readiness is checked by the worker or service at startup."

    return HealthResponse(
        status=overall,
        app_name=settings.app_name,
        version=settings.app_version,
        timestamp=datetime.now(timezone.utc).isoformat(),
        database=db_status,
        llm_provider=settings.llm_provider,
        execution_backend=execution_backend,
        execution_ready=execution_ready,
        execution_message=execution_message,
        worker_ready=worker_ready,
    )
