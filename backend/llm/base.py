"""
BaseLLMProvider — Abstract LLM Provider Interface.

Defines the contract for text generation and Pydantic structured output.
All concrete providers (Ollama, OpenAI, Mock) implement this base class.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class LLMProviderError(Exception):
    """Base exception for LLM provider errors."""


class RateLimitError(LLMProviderError):
    """Raised when a rate limit remains after all retry attempts."""


class QuotaExhaustedError(RateLimitError):
    """Raised immediately when a daily quota (e.g. TPD / tokens per day) is exhausted.

    Indicates retrying is futile until the quota resets.
    """

    def __init__(
        self,
        message: str,
        limit_type: str = "TPD",
        limit_value: int | None = None,
        used_value: int | None = None,
        requested_value: int | None = None,
        retry_after: float | None = None,
    ) -> None:
        super().__init__(message)
        self.limit_type = limit_type
        self.limit_value = limit_value
        self.used_value = used_value
        self.requested_value = requested_value
        self.retry_after = retry_after



class BaseLLMProvider(ABC):
    """Abstract LLM Provider interface."""

    @property
    @abstractmethod
    def provider_name(self) -> str:
        """Name identifier of provider."""
        ...

    @property
    @abstractmethod
    def model_name(self) -> str:
        """Name identifier of configured model."""
        ...

    @abstractmethod
    def generate(
        self,
        prompt: str,
        system_prompt: str | None = None,
        **kwargs: Any,
    ) -> str:
        """
        Generate raw text response given prompt and optional system prompt.
        """
        ...

    @abstractmethod
    def generate_structured(
        self,
        schema: type[T],
        prompt: str,
        system_prompt: str | None = None,
        **kwargs: Any,
    ) -> T:
        """
        Generate structured output conforming to the Pydantic `schema`.

        Validates the output against the model; raises LLMProviderError if
        validation fails.
        """
        ...

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """
        Check provider health / availability.

        Returns (is_available, status_message).
        """
        ...


def normalize_usage(raw: Any) -> dict[str, int] | None:
    """Coerce provider token usage dict into clean integer counts, or None."""
    if not isinstance(raw, dict) or not raw:
        return None
    prompt_raw = raw.get("prompt_tokens", 0)
    completion_raw = raw.get("completion_tokens", 0)
    total_raw = raw.get("total_tokens", 0)
    if any(isinstance(v, bool) or not isinstance(v, (int, float)) for v in (prompt_raw, completion_raw, total_raw)):
        return None
    prompt_t = max(0, int(prompt_raw))
    completion_t = max(0, int(completion_raw))
    total_t = max(0, int(total_raw)) or (prompt_t + completion_t)
    if prompt_t == 0 and completion_t == 0 and total_t == 0:
        return None
    return {
        "prompt_tokens": prompt_t,
        "completion_tokens": completion_t,
        "total_tokens": total_t,
    }


def merge_usage(acc: dict[str, int] | None, raw: Any) -> dict[str, int] | None:
    """Accumulate provider token counts across multi-call stages."""
    norm = normalize_usage(raw)
    if not norm:
        return acc
    if not acc:
        return dict(norm)
    return {
        "prompt_tokens": acc["prompt_tokens"] + norm["prompt_tokens"],
        "completion_tokens": acc["completion_tokens"] + norm["completion_tokens"],
        "total_tokens": acc["total_tokens"] + norm["total_tokens"],
    }


def read_provider_usage(provider: Any) -> dict[str, int] | None:
    """Safely read normalized last_usage from provider __dict__ without touching MagicMock attributes."""
    try:
        raw = object.__getattribute__(provider, "__dict__").get("last_usage")
        return normalize_usage(raw)
    except Exception:
        return None


def reset_provider_usage(provider: Any) -> None:
    """Clear dict-based last_usage on an LLM provider before invoking a stage."""
    try:
        current = object.__getattribute__(provider, "__dict__").get("last_usage")
        if isinstance(current, dict):
            provider.last_usage = {}
    except Exception:
        pass
