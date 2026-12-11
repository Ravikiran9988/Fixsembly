"""Isolated per-workspace Python dependency resolution for uploaded projects."""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from backend.core.config import settings
from backend.core.logging import get_logger
from backend.execution.workspace import _is_within

logger = get_logger(__name__)

try:
    import tomllib  # Python 3.11+
except ImportError:  # pragma: no cover - Python 3.10 fallback
    try:
        import tomli as tomllib  # type: ignore[no-redef]
    except ImportError:  # pragma: no cover
        tomllib = None  # type: ignore[assignment]

_STAMP_FILENAME = ".fixsembly_deps.json"
_FORBIDDEN_PIP_FLAGS = frozenset({
    "--target",
    "-t",
    "--prefix",
    "--root",
    "--python",
    "--user",
    "--install-option",
    "--global-option",
    "--config-settings",
    "--index-url",
    "-i",
    "--extra-index-url",
})
_OPTIONAL_DEP_GROUPS = frozenset({"test", "tests", "dev", "testing"})
_INLINE_COMMENT_RE = re.compile(r"(?:^|\s+)#.*$")
_PKG_NAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*")


class DependencyManifest(BaseModel):
    """Parsed dependency metadata discovered in a project workspace."""

    manifests: list[str] = Field(default_factory=list)
    requirements_files: list[str] = Field(default_factory=list)
    requirement_lines: list[str] = Field(default_factory=list)
    pyproject_dependencies: list[str] = Field(default_factory=list)
    rejected_entries: list[str] = Field(default_factory=list)
    has_dependencies: bool = False
    fingerprint: str = ""

    @property
    def all_dependencies(self) -> list[str]:
        return [*self.requirement_lines, *self.pyproject_dependencies]


class DependencyResolutionResult(BaseModel):
    """Outcome of ensuring an isolated virtual environment for a workspace."""

    status: str
    has_dependencies: bool = False
    manifests: list[str] = Field(default_factory=list)
    dependencies: list[str] = Field(default_factory=list)
    venv_dir: str | None = None
    python_executable: str = Field(default_factory=lambda: sys.executable)
    fingerprint: str = ""
    duration_seconds: float = 0.0
    stdout: str = ""
    stderr: str = ""
    error_message: str | None = None


def _is_safe_path_token(raw_path: str, base_dir: Path, project_root: Path) -> bool:
    """Reject traversal, home escapes, URL schemes, and paths outside project_root."""
    cleaned = raw_path.strip().strip('"').strip("'")
    if not cleaned:
        return False
    lowered = cleaned.lower()
    if "://" in lowered or lowered.startswith("file:"):
        return False
    parts = cleaned.replace("\\", "/").split("/")
    if ".." in parts:
        return False
    if cleaned.startswith("/") or (len(cleaned) >= 2 and cleaned[1] == ":"):
        return False
    candidate = (base_dir / cleaned).resolve()
    return _is_within(candidate, project_root)


def _validate_requirement_spec(
    raw_line: str,
    base_dir: Path,
    project_root: Path,
) -> tuple[str | None, str | None]:
    """Validate one requirement line; returns (normalized_spec, rejection_reason)."""
    tokens = raw_line.strip().split()
    if not tokens:
        return None, None

    first = tokens[0]
    first_flag = first.split("=", 1)[0].lower()
    if first_flag in _FORBIDDEN_PIP_FLAGS:
        return None, f"Disallowed pip option {first_flag!r} in {raw_line!r}"

    if first in ("-e", "--editable"):
        if len(tokens) < 2 or not _is_safe_path_token(tokens[1], base_dir, project_root):
            return None, f"Unsafe editable dependency path in {raw_line!r}"
        rel = str((base_dir / tokens[1]).resolve())
        return f"-e {rel}", None

    if first.startswith(".") or "/" in first or "\\" in first or ":" in first:
        if "://" in first.lower() or "git+" in first.lower():
            return None, f"Remote/VCS URL dependencies are disallowed in {raw_line!r}"
        if not _is_safe_path_token(first, base_dir, project_root):
            return None, f"Unsafe local path dependency in {raw_line!r}"

    if ".." in raw_line.replace("\\", "/").split("/"):
        return None, f"Path traversal rejected in {raw_line!r}"

    return " ".join(tokens), None


def _parse_requirements_file(
    req_path: Path,
    project_root: Path,
    seen: set[Path] | None = None,
) -> tuple[list[str], list[str], list[str]]:
    """Recursively parse a requirements.txt file inside project_root."""
    resolved = req_path.resolve()
    if seen is None:
        seen = set()
    if resolved in seen or not resolved.is_file():
        return [], [], []
    seen.add(resolved)

    specs: list[str] = []
    rejected: list[str] = []
    files: list[str] = [str(resolved.relative_to(project_root.resolve())).replace("\\", "/")]

    try:
        text = resolved.read_text(encoding="utf-8-sig", errors="replace")
    except OSError as exc:
        return specs, [f"Failed reading {req_path.name}: {exc}"], files

    for raw in text.splitlines():
        line = _INLINE_COMMENT_RE.sub("", raw).strip()
        if not line:
            continue

        tokens = line.split()
        if tokens[0] in ("-r", "--requirement"):
            if len(tokens) < 2 or not _is_safe_path_token(tokens[1], resolved.parent, project_root):
                rejected.append(f"Unsafe requirement include {line!r}")
                continue
            nested = (resolved.parent / tokens[1]).resolve()
            n_specs, n_rej, n_files = _parse_requirements_file(nested, project_root, seen)
            specs.extend(n_specs)
            rejected.extend(n_rej)
            files.extend(n_files)
            continue

        spec, err = _validate_requirement_spec(line, resolved.parent, project_root)
        if err:
            rejected.append(err)
        elif spec:
            specs.append(spec)

    return specs, rejected, files


def _format_poetry_dep(name: str, val: Any) -> str | None:
    """Convert simple Poetry dependency constraints into PEP 508 strings."""
    if name.lower() == "python":
        return None
    if isinstance(val, dict):
        if val.get("optional"):
            return None
        val = val.get("version", "*")
    if not isinstance(val, str):
        return name
    clean = val.strip()
    if not clean or clean == "*":
        return name
    if clean.startswith("^"):
        return f"{name}>={clean[1:]}"
    if clean.startswith("~"):
        return f"{name}~={clean[1:]}"
    if clean[0] in ("<", ">", "=", "!"):
        return f"{name}{clean}"
    return f"{name}=={clean}"


def _parse_pyproject_toml(pyproject_path: Path, project_root: Path) -> tuple[list[str], list[str]]:
    """Extract runtime & test dependencies from pyproject.toml."""
    if tomllib is None or not pyproject_path.is_file():
        return [], []

    try:
        data = tomllib.loads(pyproject_path.read_text(encoding="utf-8-sig"))
    except Exception as exc:
        return [], [f"Invalid pyproject.toml: {exc}"]

    raw_specs: list[str] = []
    project_sec = data.get("project")
    if isinstance(project_sec, dict):
        deps = project_sec.get("dependencies")
        if isinstance(deps, list):
            raw_specs.extend(str(item) for item in deps if isinstance(item, str))
        opt_deps = project_sec.get("optional-dependencies")
        if isinstance(opt_deps, dict):
            for grp, items in opt_deps.items():
                if str(grp).lower() in _OPTIONAL_DEP_GROUPS and isinstance(items, list):
                    raw_specs.extend(str(item) for item in items if isinstance(item, str))

    poetry_sec = (data.get("tool") or {}).get("poetry") if isinstance(data.get("tool"), dict) else None
    if isinstance(poetry_sec, dict):
        for bucket in (
            poetry_sec.get("dependencies"),
            poetry_sec.get("dev-dependencies"),
            ((poetry_sec.get("group") or {}).get("dev") or {}).get("dependencies"),
            ((poetry_sec.get("group") or {}).get("test") or {}).get("dependencies"),
        ):
            if isinstance(bucket, dict):
                for pkg_name, pkg_val in bucket.items():
                    formatted = _format_poetry_dep(str(pkg_name), pkg_val)
                    if formatted:
                        raw_specs.append(formatted)

    specs: list[str] = []
    rejected: list[str] = []
    for raw in raw_specs:
        spec, err = _validate_requirement_spec(raw, pyproject_path.parent, project_root)
        if err:
            rejected.append(err)
        elif spec:
            specs.append(spec)
    return specs, rejected


def detect_project_dependencies(project_path: Path) -> DependencyManifest:
    """Detect and validate dependencies declared in requirements.txt or pyproject.toml."""
    resolved_root = project_path.resolve()
    manifests: list[str] = []
    req_lines: list[str] = []
    req_files: list[str] = []
    pyproject_deps: list[str] = []
    rejected: list[str] = []

    req_txt = resolved_root / "requirements.txt"
    if req_txt.is_file():
        parsed, req_rej, parsed_files = _parse_requirements_file(req_txt, resolved_root)
        req_lines.extend(parsed)
        rejected.extend(req_rej)
        req_files.extend(parsed_files)
        if parsed or req_rej:
            manifests.append("requirements.txt")

    pyproject_toml = resolved_root / "pyproject.toml"
    if pyproject_toml.is_file():
        p_specs, p_rej = _parse_pyproject_toml(pyproject_toml, resolved_root)
        pyproject_deps.extend(p_specs)
        rejected.extend(p_rej)
        if p_specs or p_rej:
            manifests.append("pyproject.toml")

    has_deps = bool(req_lines or pyproject_deps)
    fingerprint = ""
    if has_deps or rejected:
        payload = json.dumps(
            {
                "py": f"{sys.version_info.major}.{sys.version_info.minor}",
                "manifests": manifests,
                "req": req_lines,
                "pyproject": pyproject_deps,
                "rejected": rejected,
            },
            sort_keys=True,
        )
        fingerprint = hashlib.sha256(payload.encode("utf-8")).hexdigest()

    return DependencyManifest(
        manifests=manifests,
        requirements_files=req_files,
        requirement_lines=req_lines,
        pyproject_dependencies=pyproject_deps,
        rejected_entries=rejected,
        has_dependencies=has_deps,
        fingerprint=fingerprint,
    )


def resolve_venv_dir(project_path: Path) -> Path:
    """Return an isolated .venv directory located outside project_path when in a workspace."""
    resolved = project_path.resolve()
    for candidate in (resolved, *resolved.parents):
        if candidate.name.startswith("run_") or (candidate / "project_root").is_file():
            return candidate / ".venv"
    if resolved.name == "project":
        return resolved.parent / ".venv"
    return resolved.parent / f".fixsembly_venv_{resolved.name}"


def _venv_python_path(venv_dir: Path) -> Path:
    """Return the platform-appropriate Python executable inside *venv_dir*."""
    win_py = venv_dir / "Scripts" / "python.exe"
    posix_py = venv_dir / "bin" / "python"
    if sys.platform == "win32":
        if posix_py.exists() and not win_py.exists():
            return posix_py
        return win_py
    return posix_py


def _with_pytest_requirement(specs: list[str]) -> list[str]:
    """Ensure 'pytest' is included in isolated venv installation specs."""
    has_pytest = False
    for spec in specs:
        stripped = spec.strip()
        if stripped.startswith("-e "):
            continue
        m = _PKG_NAME_RE.match(stripped)
        if m and m.group(0).lower().replace("_", "-") == "pytest":
            has_pytest = True
            break
    if has_pytest:
        return list(specs)
    return [*specs, "pytest"]


def _split_install_spec_args(specs: list[str]) -> list[str]:
    """Flatten '-e path' specs into separate subprocess arguments safely."""
    args: list[str] = []
    for spec in specs:
        if spec.startswith("-e "):
            args.extend(["-e", spec[3:].strip()])
        else:
            args.append(spec)
    return args


def _run_dep_subprocess(
    cmd: list[str],
    cwd: Path,
    timeout: int,
) -> subprocess.CompletedProcess[str]:
    """Execute a dependency provisioning command without touching pytest's subprocesses."""
    return subprocess.run(
        cmd,
        cwd=str(cwd),
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def _read_stamp(venv_dir: Path) -> dict[str, Any] | None:
    stamp_path = venv_dir / _STAMP_FILENAME
    if not stamp_path.is_file():
        return None
    try:
        data = json.loads(stamp_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except Exception:
        return None


def _write_stamp(venv_dir: Path, payload: dict[str, Any]) -> None:
    venv_dir.mkdir(parents=True, exist_ok=True)
    stamp_path = venv_dir / _STAMP_FILENAME
    stamp_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def ensure_project_environment(
    project_path: Path,
    timeout: int | None = None,
) -> DependencyResolutionResult:
    """
    Detect project manifests and provision an isolated .venv when dependencies exist.

    Returns immediately using sys.executable when a project has no dependencies
    or isolation is disabled, preserving zero overhead for dependency-free runs.
    """
    resolved_project = project_path.resolve()
    manifest = detect_project_dependencies(resolved_project)
    all_deps = manifest.all_dependencies

    if manifest.rejected_entries:
        msg = "; ".join(manifest.rejected_entries)
        logger.warning("[DEPS REJECTED] project=%s reason=%s", resolved_project, msg)
        return DependencyResolutionResult(
            status="rejected_manifest",
            has_dependencies=manifest.has_dependencies,
            manifests=manifest.manifests,
            dependencies=all_deps,
            fingerprint=manifest.fingerprint,
            python_executable=sys.executable,
            error_message=f"Rejected unsafe dependency entry: {msg}",
        )

    if not settings.dependency_isolation_enabled:
        return DependencyResolutionResult(
            status="skipped_disabled",
            has_dependencies=manifest.has_dependencies,
            manifests=manifest.manifests,
            dependencies=all_deps,
            fingerprint=manifest.fingerprint,
            python_executable=sys.executable,
        )

    if not manifest.has_dependencies:
        return DependencyResolutionResult(
            status="skipped_no_manifests",
            has_dependencies=False,
            manifests=[],
            dependencies=[],
            python_executable=sys.executable,
        )

    venv_dir = resolve_venv_dir(resolved_project)
    venv_python = _venv_python_path(venv_dir)
    stamp = _read_stamp(venv_dir)
    if (
        stamp
        and stamp.get("status") == "installed"
        and stamp.get("fingerprint") == manifest.fingerprint
        and venv_python.exists()
    ):
        logger.debug("[DEPS CACHE HIT] project=%s venv=%s", resolved_project, venv_dir)
        return DependencyResolutionResult(
            status="cached",
            has_dependencies=True,
            manifests=manifest.manifests,
            dependencies=all_deps,
            venv_dir=str(venv_dir),
            python_executable=str(venv_python),
            fingerprint=manifest.fingerprint,
            duration_seconds=float(stamp.get("duration_seconds") or 0.0),
        )

    effective_timeout = timeout or settings.dependency_install_timeout_seconds
    start = time.monotonic()

    try:
        if not venv_python.exists():
            logger.info("[DEPS VENV] Creating isolated venv at %s", venv_dir)
            venv_proc = _run_dep_subprocess(
                [sys.executable, "-m", "venv", str(venv_dir)],
                resolved_project,
                effective_timeout,
            )
            if venv_proc.returncode != 0:
                dur = round(time.monotonic() - start, 3)
                err_msg = (venv_proc.stderr or venv_proc.stdout or "Failed creating virtual environment")[-4000:]
                return DependencyResolutionResult(
                    status="install_failed",
                    has_dependencies=True,
                    manifests=manifest.manifests,
                    dependencies=all_deps,
                    venv_dir=str(venv_dir),
                    python_executable=sys.executable,
                    fingerprint=manifest.fingerprint,
                    duration_seconds=dur,
                    stdout=(venv_proc.stdout or "")[-4000:],
                    stderr=(venv_proc.stderr or "")[-4000:],
                    error_message=err_msg,
                )
            venv_python = _venv_python_path(venv_dir)

        install_specs = _with_pytest_requirement(all_deps)
        pip_cmd = [
            str(venv_python),
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--no-input",
        ]
        if settings.dependency_wheelhouse_dir:
            wh_dir = Path(settings.dependency_wheelhouse_dir)
            if wh_dir.is_dir():
                pip_cmd.extend(["--find-links", str(wh_dir)])
        pip_cmd.extend(_split_install_spec_args(install_specs))

        logger.info(
            "[DEPS INSTALL] project=%s manifests=%s packages=%d",
            resolved_project,
            manifest.manifests,
            len(all_deps),
        )
        pip_proc = _run_dep_subprocess(
            pip_cmd,
            resolved_project,
            effective_timeout,
        )
        dur = round(time.monotonic() - start, 3)

        if pip_proc.returncode != 0:
            err_tail = (pip_proc.stderr or pip_proc.stdout or "Dependency installation failed")[-4000:]
            logger.warning("[DEPS INSTALL FAILED] project=%s duration=%.2fs", resolved_project, dur)
            return DependencyResolutionResult(
                status="install_failed",
                has_dependencies=True,
                manifests=manifest.manifests,
                dependencies=all_deps,
                venv_dir=str(venv_dir),
                python_executable=sys.executable,
                fingerprint=manifest.fingerprint,
                duration_seconds=dur,
                stdout=(pip_proc.stdout or "")[-4000:],
                stderr=(pip_proc.stderr or "")[-4000:],
                error_message=err_tail,
            )

        _write_stamp(
            venv_dir,
            {
                "status": "installed",
                "fingerprint": manifest.fingerprint,
                "manifests": manifest.manifests,
                "dependencies": all_deps,
                "duration_seconds": dur,
            },
        )
        logger.info("[DEPS READY] project=%s venv=%s duration=%.2fs", resolved_project, venv_dir, dur)
        return DependencyResolutionResult(
            status="installed",
            has_dependencies=True,
            manifests=manifest.manifests,
            dependencies=all_deps,
            venv_dir=str(venv_dir),
            python_executable=str(venv_python),
            fingerprint=manifest.fingerprint,
            duration_seconds=dur,
            stdout=(pip_proc.stdout or "")[-4000:],
            stderr=(pip_proc.stderr or "")[-4000:],
        )

    except subprocess.TimeoutExpired as exc:
        dur = round(time.monotonic() - start, 3)
        return DependencyResolutionResult(
            status="install_failed",
            has_dependencies=True,
            manifests=manifest.manifests,
            dependencies=all_deps,
            venv_dir=str(venv_dir),
            python_executable=sys.executable,
            fingerprint=manifest.fingerprint,
            duration_seconds=dur,
            stdout=(str(exc.stdout or ""))[-4000:],
            stderr=(str(exc.stderr or ""))[-4000:],
            error_message=f"Dependency installation timed out after {effective_timeout}s",
        )
    except OSError as exc:
        dur = round(time.monotonic() - start, 3)
        return DependencyResolutionResult(
            status="install_failed",
            has_dependencies=True,
            manifests=manifest.manifests,
            dependencies=all_deps,
            venv_dir=str(venv_dir),
            python_executable=sys.executable,
            fingerprint=manifest.fingerprint,
            duration_seconds=dur,
            stderr=str(exc),
            error_message=f"Dependency installation error: {exc}",
        )


def get_workspace_dependency_status(project_path: Path | str | None) -> dict[str, Any] | None:
    """Return read-only dependency status for a workspace if manifests exist."""
    if not project_path:
        return None
    path = Path(project_path)
    if not path.is_dir():
        return None

    manifest = detect_project_dependencies(path)
    if not manifest.manifests and not manifest.rejected_entries:
        return None

    venv_dir = resolve_venv_dir(path)
    stamp = _read_stamp(venv_dir)
    if manifest.rejected_entries:
        status_val = "rejected_manifest"
    elif not settings.dependency_isolation_enabled:
        status_val = "skipped_disabled"
    elif stamp and stamp.get("fingerprint") == manifest.fingerprint and stamp.get("status") == "installed":
        status_val = "resolved"
    else:
        status_val = "pending_or_failed"

    return {
        "status": status_val,
        "isolated": status_val == "resolved",
        "manifests": manifest.manifests,
        "dependencies": manifest.all_dependencies,
        "rejected_entries": manifest.rejected_entries,
        "duration_seconds": float(stamp.get("duration_seconds")) if stamp and stamp.get("duration_seconds") is not None else None,
    }
