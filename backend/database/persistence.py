"""
Database Persistence Helpers for Fixsembly.

Provides authoritative upsert functions for Iteration and Run records,
ensuring all agent outputs (Architect, Coder, Test, Reviewer) and test metrics
are immediately and transactionally committed to the database.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from backend.core.logging import get_logger
from backend.database.models import Iteration

logger = get_logger(__name__)


def upsert_iteration(
    db: Session | None,
    run_id: str,
    iteration_number: int,
    architecture_plan: dict[str, Any] | None = None,
    code_changes: list[dict[str, Any]] | dict[str, Any] | None = None,
    test_results: dict[str, Any] | None = None,
    review_result: dict[str, Any] | None = None,
    tests_passed: int | None = None,
    tests_failed: int | None = None,
    approved: bool | None = None,
    duration_seconds: float | None = None,
    stage_timings: dict[str, Any] | None = None,
    token_usage: dict[str, Any] | None = None,
) -> Iteration | None:
    """
    Atomically insert or update an Iteration record for a given run and iteration number.

    Commits immediately so that data is visible in real-time to status and results endpoints.
    """
    if not db or not run_id:
        return None

    try:
        it = (
            db.query(Iteration)
            .filter(
                Iteration.run_id == run_id,
                Iteration.iteration_number == iteration_number,
            )
            .first()
        )
        if not it:
            it = Iteration(
                run_id=run_id,
                iteration_number=iteration_number,
            )
            db.add(it)

        if architecture_plan is not None:
            it.architecture_plan = architecture_plan
        if code_changes is not None:
            if isinstance(code_changes, dict):
                code_changes = [code_changes]
            it.code_changes = code_changes
        if test_results is not None:
            it.test_results = test_results
        if review_result is not None:
            it.review_result = review_result
        if tests_passed is not None:
            it.tests_passed = tests_passed
        if tests_failed is not None:
            it.tests_failed = tests_failed
        if approved is not None:
            it.approved = approved
        if duration_seconds is not None:
            it.duration_seconds = duration_seconds
        if stage_timings is not None:
            merged_timings = dict(it.stage_timings or {})
            for stage_key, val in stage_timings.items():
                if isinstance(val, (int, float)) and not isinstance(val, bool):
                    merged_timings[stage_key] = round(float(val), 3)
            it.stage_timings = merged_timings
        if token_usage is not None:
            merged_usage = {
                k: dict(v)
                for k, v in (it.token_usage or {}).items()
                if isinstance(v, dict) and k != "total"
            }
            for stage_key, u in token_usage.items():
                if stage_key == "total" or not isinstance(u, dict):
                    continue
                merged_usage[stage_key] = {
                    "prompt_tokens": int(u.get("prompt_tokens", 0) or 0),
                    "completion_tokens": int(u.get("completion_tokens", 0) or 0),
                    "total_tokens": int(u.get("total_tokens", 0) or 0),
                }
            if merged_usage:
                p_sum = sum(v.get("prompt_tokens", 0) for v in merged_usage.values())
                c_sum = sum(v.get("completion_tokens", 0) for v in merged_usage.values())
                t_sum = sum(v.get("total_tokens", 0) for v in merged_usage.values()) or (p_sum + c_sum)
                merged_usage["total"] = {
                    "prompt_tokens": p_sum,
                    "completion_tokens": c_sum,
                    "total_tokens": t_sum,
                }
            it.token_usage = merged_usage

        db.commit()
        db.refresh(it)
        return it

    except Exception as exc:
        logger.warning(
            "Failed to upsert iteration (run_id=%s, iteration=%d): %s",
            run_id, iteration_number, exc,
        )
        try:
            db.rollback()
        except Exception:
            pass
        return None
