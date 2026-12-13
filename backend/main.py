"""FastAPI application factory."""
from __future__ import annotations

import asyncio
import logging
import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.auth import auth_router
from backend.api.guest_run_access import GuestRunAccessMiddleware
from backend.api.guests import router as guests_router
from backend.api.health import router as health_router
from backend.api.projects import router as projects_router
from backend.api.runs import router as runs_router
from backend.core.config import settings
from backend.core.logging import setup_logging
from backend.database.init_db import init_db

logger = logging.getLogger(__name__)


def _sweep_expired_workspaces() -> None:
    """Run one synchronous TTL sweep against inactive on-disk workspaces."""
    from backend.database.session import SessionLocal
    from backend.execution.workspace import cleanup_expired_workspaces

    db = SessionLocal()
    try:
        summary = cleanup_expired_workspaces(base_dir=settings.workspace_path, db=db)
        if summary.removed:
            logger.info(
                "Workspace TTL cleanup removed %d expired directory(s), freed %d bytes",
                summary.removed,
                summary.freed_bytes,
            )
    except Exception as exc:
        logger.warning("Workspace TTL cleanup error (non-fatal): %s", exc)
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    setup_logging()
    logger.info("Starting %s v%s", settings.app_name, settings.app_version)
    production = settings.is_production
    strict_llm = os.environ.get("STRICT_LLM_VALIDATION") == "true"
    if settings.worker_queue_enabled and not settings.database_url.startswith(
        ("postgres://", "postgresql://", "postgresql+")
    ):
        raise RuntimeError("The durable worker queue requires PostgreSQL; SQLite is local-test only.")
    if production or strict_llm:
        settings.validate_production_llm_config()
        logger.info(
            "Production Groq LLM config validated successfully (model=%s)",
            settings.openai_model,
        )
    if production:
        if settings.worker_queue_enabled:
            if settings.execution_backend != "docker":
                raise RuntimeError(
                    "WORKER_QUEUE_ENABLED requires EXECUTION_BACKEND=docker in production."
                )
            # The API never receives Docker daemon access. The independent worker
            # validates its Docker endpoint and executes restricted per-job containers.
            logger.info(
                "Durable repair queue enabled; execution is delegated to the isolated worker."
            )
        elif settings.execution_backend == "docker":
            from backend.execution.docker import DockerExecutionBackend

            DockerExecutionBackend()
            logger.info("Production Docker sandbox validated successfully")
        else:
            # Keep health and account services online, but fail closed for repairs.
            logger.error(
                "Unsafe local execution is disabled in production. "
                "Repair requests will return HTTP 503 until an isolated worker is configured."
            )

    init_db()

    cleanup_task: asyncio.Task[None] | None = None
    if settings.workspace_ttl_hours > 0:
        await asyncio.to_thread(_sweep_expired_workspaces)
        if settings.workspace_cleanup_interval_minutes > 0:
            interval_sec = settings.workspace_cleanup_interval_minutes * 60

            async def _cleanup_loop() -> None:
                while True:
                    await asyncio.sleep(interval_sec)
                    await asyncio.to_thread(_sweep_expired_workspaces)

            cleanup_task = asyncio.create_task(_cleanup_loop())

    logger.info("Application ready")
    try:
        yield
    finally:
        if cleanup_task is not None:
            cleanup_task.cancel()
            with suppress(asyncio.CancelledError):
                await cleanup_task
        logger.info("Shutting down %s", settings.app_name)


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Fixsembly: Self-Healing Multi-Agent Software Engineering System. "
            "Three Agents. One Verified Fix. Red to green, automatically."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        redoc_url="/redoc",
    )
    origins = [
        o.strip() for o in settings.cors_origins.split(",") if o.strip()
    ] or ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:8501", "http://127.0.0.1:8501"]
    app.add_middleware(GuestRunAccessMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        # Permit unique Vercel/Render preview hosts without a literal wildcard
        # (which Starlette does not interpret as an origin pattern).
        allow_origin_regex=r"https://[a-zA-Z0-9-]+[.](?:vercel[.]app|onrender[.]com)",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    app.include_router(auth_router, prefix="/api/auth", tags=["auth"])
    app.include_router(auth_router, prefix="/auth", tags=["auth-alias"], include_in_schema=False)
    app.include_router(guests_router)
    app.include_router(projects_router)
    app.include_router(runs_router)

    return app
app = create_app()
