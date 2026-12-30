from __future__ import annotations

import asyncio
import contextlib
import shutil
import time
import uuid
from pathlib import Path


def ensure_temp_root(root_dir: Path) -> Path:
    root_dir.mkdir(parents=True, exist_ok=True)
    return root_dir


def create_request_workspace(root_dir: Path) -> Path:
    """Create an isolated UUID temporary directory for a single API request."""
    ensure_temp_root(root_dir)
    job_dir = root_dir / str(uuid.uuid4())
    job_dir.mkdir(parents=True, exist_ok=True)
    return job_dir


def remove_workspace(job_dir: Path | None) -> None:
    if job_dir is None:
        return
    shutil.rmtree(job_dir, ignore_errors=True)


def purge_expired_workspaces(root_dir: Path, ttl_seconds: int, now: float | None = None) -> int:
    """Delete isolated job directories older than ttl_seconds; return count removed."""
    if not root_dir.exists():
        return 0

    current_time = time.time() if now is None else now
    cutoff = current_time - ttl_seconds
    removed = 0

    for entry in root_dir.iterdir():
        if not entry.is_dir():
            continue
        try:
            newest_mtime = entry.stat().st_mtime
            for child in entry.rglob("*"):
                with contextlib.suppress(OSError):
                    newest_mtime = max(newest_mtime, child.stat().st_mtime)
            if newest_mtime < cutoff:
                shutil.rmtree(entry, ignore_errors=True)
                removed += 1
        except OSError:
            continue

    return removed


async def periodic_cleanup_loop(root_dir: Path, ttl_seconds: int, interval_seconds: int) -> None:
    """Background asyncio task sweeping expired temporary download directories."""
    ensure_temp_root(root_dir)
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            purge_expired_workspaces(root_dir, ttl_seconds)
        except asyncio.CancelledError:
            raise
        except Exception:
            # Never crash background sweep loop on transient filesystem errors
            continue
