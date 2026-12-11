"""
Workspace Manager — Phase 2.

Each repair run gets a unique, isolated workspace on disk.
"""

from __future__ import annotations

import os
import shutil
import stat
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from backend.core.config import settings
from backend.core.logging import get_logger

logger = get_logger(__name__)

_MAX_FILES = settings.max_workspace_files
_MAX_UNCOMPRESSED_BYTES = settings.max_upload_size_mb * 1024 * 1024 * 10


class WorkspaceError(Exception):
    """Base class for workspace-related errors."""


class ZipValidationError(WorkspaceError):
    """Raised when the uploaded ZIP is invalid or dangerous."""


class PathTraversalError(WorkspaceError):
    """Raised when a path attempts to escape the workspace."""


def _is_within(path: Path, root: Path) -> bool:
    """Return True only when path is root or a descendant of root."""
    try:
        path.resolve().relative_to(root.resolve())
        return True
    except ValueError:
        return False


def _rmtree_force(target: Path) -> None:
    """Recursively remove *target*, clearing read-only attributes (e.g. Windows .git packfiles)."""
    if not target.exists():
        return

    def _remove_readonly(func, path, exc_info):
        try:
            os.chmod(path, stat.S_IWRITE)
            func(path)
        except Exception:
            pass

    shutil.rmtree(target, onerror=_remove_readonly)


def cleanup_workspace_path(
    workspace_path: str | Path,
    base_dir: Path | None = None,
) -> bool:
    """Safely remove a validated ``run_*`` workspace directory inside *base_dir*."""
    resolved_base = (base_dir or settings.workspace_path).resolve()
    target = Path(workspace_path).resolve()
    if (
        target == resolved_base
        or not target.name.startswith("run_")
        or not _is_within(target, resolved_base)
        or not target.is_dir()
    ):
        return False
    _rmtree_force(target)
    logger.info("Workspace cleaned up: %s", target)
    return not target.exists()


class WorkspaceCleanupSummary(BaseModel):
    """Telemetry returned by expired-workspace TTL sweeps."""

    scanned: int = 0
    removed: int = 0
    skipped_active: int = 0
    freed_bytes: int = 0
    removed_paths: list[str] = Field(default_factory=list)


def _to_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def cleanup_expired_workspaces(
    base_dir: Path | None = None,
    ttl_hours: float | None = None,
    db: Any = None,
    now: datetime | None = None,
) -> WorkspaceCleanupSummary:
    """Remove inactive ``run_*`` workspaces older than *ttl_hours* while sparing active runs."""
    eff_ttl = settings.workspace_ttl_hours if ttl_hours is None else ttl_hours
    summary = WorkspaceCleanupSummary()
    if eff_ttl <= 0:
        return summary

    target_base = (Path(base_dir) if base_dir is not None else settings.workspace_path).resolve()
    if not target_base.is_dir():
        return summary

    ref_now = _to_utc(now) or datetime.now(timezone.utc)
    cutoff = ref_now - timedelta(hours=eff_ttl)

    active_paths: set[Path] = set()
    latest_db_activity: dict[Path, datetime] = {}
    if db is not None:
        try:
            from backend.database.models import Project, Run

            rows = db.query(Project, Run).outerjoin(Run, Run.project_id == Project.id).all()
            for proj, run in rows:
                if not proj or not proj.workspace_path:
                    continue
                ws_res = Path(proj.workspace_path).resolve()
                if run is not None and run.status in ("running", "pending"):
                    active_paths.add(ws_res)
                if run is not None:
                    candidates = [
                        dt
                        for dt in (
                            _to_utc(run.finished_at),
                            _to_utc(run.started_at),
                            _to_utc(run.created_at),
                        )
                        if dt is not None
                    ]
                else:
                    up_dt = _to_utc(proj.uploaded_at)
                    candidates = [up_dt] if up_dt is not None else []
                if candidates:
                    newest = max(candidates)
                    prev = latest_db_activity.get(ws_res)
                    if prev is None or newest > prev:
                        latest_db_activity[ws_res] = newest
        except Exception as exc:
            logger.warning("TTL sweep DB inspection skipped: %s", exc)

    for entry in target_base.iterdir():
        if not entry.is_dir() or not entry.name.startswith("run_") or not _is_within(entry, target_base):
            continue
        summary.scanned += 1
        resolved_entry = entry.resolve()
        if resolved_entry in active_paths:
            summary.skipped_active += 1
            continue

        mtimes = [resolved_entry.stat().st_mtime]
        proj_sub = resolved_entry / "project"
        if proj_sub.exists():
            try:
                mtimes.append(proj_sub.stat().st_mtime)
            except OSError:
                pass
        last_activity = datetime.fromtimestamp(max(mtimes), tz=timezone.utc)
        db_dt = latest_db_activity.get(resolved_entry)
        if db_dt and db_dt > last_activity:
            last_activity = db_dt

        if last_activity >= cutoff:
            continue

        dir_bytes = 0
        try:
            for item in resolved_entry.rglob("*"):
                if item.is_file():
                    try:
                        dir_bytes += item.stat().st_size
                    except OSError:
                        pass
        except OSError:
            pass

        _rmtree_force(resolved_entry)
        if not resolved_entry.exists():
            summary.removed += 1
            summary.freed_bytes += dir_bytes
            summary.removed_paths.append(str(resolved_entry))
            logger.info("Expired workspace reclaimed (ttl=%.1fh): %s", eff_ttl, resolved_entry)

    return summary


def validate_zip(data: bytes) -> None:
    """Validate a ZIP archive before extraction."""
    max_files = settings.max_workspace_files
    max_uncompressed = settings.max_upload_size_mb * 1024 * 1024 * 10
    max_bytes = settings.max_upload_size_mb * 1024 * 1024

    if len(data) > max_bytes:
        raise ZipValidationError(
            f"Upload size {len(data):,} bytes exceeds limit of "
            f"{settings.max_upload_size_mb} MB"
        )

    try:
        import io
        with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
            entries = zf.infolist()
    except zipfile.BadZipFile as exc:
        raise ZipValidationError(f"Invalid or corrupt ZIP file: {exc}") from exc

    if len(entries) > max_files:
        raise ZipValidationError(
            f"ZIP contains {len(entries)} files; limit is {max_files}"
        )

    _FORBIDDEN_EXTENSIONS = frozenset({
        ".exe", ".dll", ".so", ".dylib", ".bat", ".cmd", ".ps1", ".msi", ".bin", ".com", ".scr"
    })

    total_uncompressed = 0
    for entry in entries:
        total_uncompressed += entry.file_size
        if total_uncompressed > max_uncompressed:
            raise ZipValidationError(
                f"Total uncompressed size exceeds "
                f"{max_uncompressed // (1024 * 1024)} MB"
            )

        name = entry.filename
        if name.startswith("/"):
            raise ZipValidationError(f"ZIP entry has absolute path: {name!r}")
        if len(name) >= 2 and name[1] == ":" and name[2:3] in ("/", "\\"):
            raise ZipValidationError(
                f"ZIP entry has Windows absolute path: {name!r}"
            )
        parts = name.replace("\\", "/").split("/")
        if ".." in parts:
            raise ZipValidationError(
                f"ZIP entry contains path traversal: {name!r}"
            )

        # Symlink detection
        if (entry.external_attr >> 16) & 0o120000 == 0o120000:
            raise ZipValidationError(f"ZIP entry contains forbidden symlink: {name!r}")

        # Check for executable or dangerous binary files
        ext = Path(name).suffix.lower()
        if ext in _FORBIDDEN_EXTENSIONS:
            raise ZipValidationError(f"ZIP entry contains forbidden binary or executable file: {name!r}")

        # Zip bomb compression ratio guard
        if entry.compress_size > 0 and (entry.file_size / entry.compress_size) > 100 and entry.file_size > 1024 * 1024:
            raise ZipValidationError(f"ZIP entry exceeds safe compression ratio threshold (potential zip bomb): {name!r}")

    logger.debug(
        "ZIP validation passed: %d entries, %d bytes uncompressed",
        len(entries),
        total_uncompressed,
    )


class WorkspaceManager:
    """Manage the lifecycle of a single repair-run workspace."""

    def __init__(self, workspace_id: str, base_dir: Path | None = None) -> None:
        self.workspace_id = workspace_id
        self._base_dir = (base_dir or settings.workspace_path).resolve()
        self._workspace_root = self._base_dir / f"run_{workspace_id}"
        self._project_path = self._workspace_root / "project"

    @classmethod
    def create(cls, base_dir: Path | None = None) -> WorkspaceManager:
        workspace_id = str(uuid.uuid4())
        wm = cls(workspace_id, base_dir)
        wm._workspace_root.mkdir(parents=True, exist_ok=True)
        wm._project_path.mkdir(parents=True, exist_ok=True)
        logger.info("Workspace created: %s", wm._workspace_root)
        return wm

    @classmethod
    def from_id(
        cls,
        workspace_id: str,
        base_dir: Path | str | None = None,
        archive_data: bytes | None = None,
    ) -> WorkspaceManager:
        base = Path(base_dir or settings.workspace_path).resolve()
        target = base / f"run_{workspace_id}"
        is_valid = target.exists() and (target / "project").exists() and _is_within(target, base)
        if not is_valid:
            if archive_data:
                logger.info(
                    "Workspace directory %s not found on local disk. Auto-restoring from archive (%d bytes)...",
                    target,
                    len(archive_data),
                )
                wm = cls(workspace_id=workspace_id, base_dir=base)
                wm._workspace_root.mkdir(parents=True, exist_ok=True)
                wm._project_path.mkdir(parents=True, exist_ok=True)
                effective_root = wm.extract_project(archive_data)
                wm.set_project_root(effective_root)
                try:
                    from backend.tools.git_tools import init_repo
                    init_repo(effective_root)
                except Exception as git_exc:
                    logger.warning("Failed to initialize git repository during restore: %s", git_exc)
                return wm
            raise WorkspaceError(f"Workspace directory {target} does not exist")
        wm = cls(workspace_id=workspace_id, base_dir=base)
        wm._workspace_root = target
        return wm


    @classmethod
    def from_project_path(cls, project_path: Path | str) -> WorkspaceManager:
        p = Path(project_path).resolve()
        ws_root: Path | None = None
        for candidate in (p, *p.parents):
            if candidate.name.startswith("run_") or (candidate / "project_root").is_file():
                ws_root = candidate
                break
        if ws_root is None:
            ws_root = p.parent if p.name == "project" else p
        ws_id = ws_root.name.removeprefix("run_")
        base = ws_root.parent.resolve()
        if not _is_within(ws_root, base):
            raise WorkspaceError("Project path is outside workspace base directory")
        wm = cls(workspace_id=ws_id, base_dir=base)
        wm._workspace_root = ws_root
        return wm

    def extract_project(self, zip_data: bytes) -> Path:
        """Validate and safely extract a ZIP archive into the project directory."""
        import io

        validate_zip(zip_data)
        self._project_path.mkdir(parents=True, exist_ok=True)
        try:
            with zipfile.ZipFile(io.BytesIO(zip_data), "r") as zf:
                project_root = self._project_path.resolve()
                for entry in zf.infolist():
                    target = (self._project_path / entry.filename).resolve()
                    if not _is_within(target, project_root):
                        raise PathTraversalError(
                            f"ZIP entry would escape workspace: {entry.filename!r}"
                        )
                zf.extractall(self._project_path)
        except (zipfile.BadZipFile, OSError) as exc:
            raise WorkspaceError(f"Extraction failed: {exc}") from exc

        effective_root = self._detect_project_root(self._project_path)
        logger.info("Project extracted to %s", effective_root)
        return effective_root

    def validate_workspace(self) -> bool:
        return self._workspace_root.exists() and self._project_path.exists()

    def get_workspace_path(self) -> Path:
        return self._workspace_root

    def get_project_path(self) -> Path:
        effective = self._workspace_root / "project_root"
        if effective.exists():
            target = effective.read_text(encoding="utf-8").strip()
            p = Path(target).resolve()
            if (_is_within(p, self._workspace_root) or _is_within(p, self._base_dir)) and p.exists():
                return p
        return self._project_path

    def set_project_root(self, path: Path) -> None:
        resolved = path.resolve()
        if not _is_within(resolved, self._workspace_root):
            raise PathTraversalError("Project root must remain inside the workspace")
        (self._workspace_root / "project_root").write_text(
            str(resolved), encoding="utf-8"
        )

    def safe_path(self, relative: str) -> Path:
        project_root = self.get_project_path().resolve()
        clean = relative.lstrip("/\\").replace("\\", "/")
        target = (project_root / clean).resolve()
        # Agent file operations must remain inside the extracted project,
        # not merely inside the enclosing run workspace (which also contains
        # metadata such as the project-root marker).
        if not _is_within(target, project_root):
            raise PathTraversalError(
                f"Path {relative!r} would escape the project directory"
            )
        return target

    def cleanup(self) -> None:
        if self._workspace_root.exists():
            _rmtree_force(self._workspace_root)
            logger.info("Workspace cleaned up: %s", self._workspace_root)

    @staticmethod
    def _detect_project_root(extracted_dir: Path) -> Path:
        entries = [e for e in extracted_dir.iterdir()]
        if len(entries) == 1 and entries[0].is_dir():
            return entries[0]
        return extracted_dir

    def __enter__(self) -> WorkspaceManager:
        return self

    def __exit__(self, *_: object) -> None:
        self.cleanup()

    def __repr__(self) -> str:
        return f"<WorkspaceManager id={self.workspace_id!r} path={self._workspace_root}>"
