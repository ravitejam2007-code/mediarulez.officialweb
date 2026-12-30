from __future__ import annotations

import json
import logging
import secrets
from typing import Any

from arq import cron
from arq.connections import RedisSettings
from redis.asyncio import Redis

from .cleanup import create_request_workspace, ensure_temp_root, purge_expired_workspaces, remove_workspace
from .config import detect_ffmpeg, load_settings
from .errors import ApiError
from .extractor import download_media
from .updater import upgrade_extractors

logger = logging.getLogger("mediarulez.worker")


async def process_media_job(ctx: dict[str, Any], job_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    """ARQ background task: merges HD streams or transcodes audio inside an isolated UUID folder."""
    settings = ctx["settings"]
    ffmpeg_status = ctx["ffmpeg_status"]
    redis: Redis = ctx["redis"]
    job_key = f"mr:job:{job_id}"
    token_key = f"mr:token:{job_id}"

    raw = await redis.get(job_key)
    record: dict[str, Any] = json.loads(raw) if raw else {"job_id": job_id}
    workspace_dir = create_request_workspace(settings.temp_root_dir)

    async def persist() -> None:
        await redis.set(job_key, json.dumps(record), ex=settings.temp_ttl_seconds + 300)

    try:
        record.update(
            status="processing",
            progress=30,
            stage="Extracting and merging streams...",
        )
        await persist()

        result = await download_media(
            url=payload["url"],
            category=payload.get("category", "video"),
            requested_format=payload.get("format", "original"),
            requested_quality=payload.get("quality", "best"),
            item_index=payload.get("item_index"),
            workspace_dir=workspace_dir,
            settings=settings,
            ffmpeg_status=ffmpeg_status,
        )

        one_time_token = secrets.token_urlsafe(24)
        await redis.set(token_key, one_time_token, ex=settings.temp_ttl_seconds)

        record.update(
            status="completed",
            progress=100,
            stage="Ready for one-time download",
            filename=result.filename,
            media_type=result.media_type,
            ext=result.ext,
            size_bytes=result.size_bytes,
            extractor=result.extractor,
            _file_path=str(result.file_path),
            _workspace_dir=str(workspace_dir),
            _public_token=one_time_token,
        )
        await persist()
        return {"job_id": job_id, "status": "completed", "filename": result.filename}
    except ApiError as exc:
        remove_workspace(workspace_dir)
        record.update(
            status="failed",
            progress=0,
            stage="Failed",
            error={"code": exc.code, "detail": exc.detail},
        )
        await persist()
        return {"job_id": job_id, "status": "failed", "code": exc.code}
    except Exception as exc:
        remove_workspace(workspace_dir)
        record.update(
            status="failed",
            progress=0,
            stage="Failed",
            error={"code": "JOB_FAILED", "detail": str(exc) or "Background processing failed."},
        )
        await persist()
        return {"job_id": job_id, "status": "failed", "code": "JOB_FAILED"}


async def cleanup_expired_jobs_cron(ctx: dict[str, Any]) -> int:
    settings = ctx["settings"]
    removed = purge_expired_workspaces(settings.temp_root_dir, settings.temp_ttl_seconds)
    if removed:
        logger.info("Swept %d expired temp job directories older than %ds.", removed, settings.temp_ttl_seconds)
    return removed


async def update_extractors_cron(ctx: dict[str, Any]) -> None:
    """Periodic maintenance task updating yt-dlp and gallery-dl safely."""
    try:
        report = upgrade_extractors(check_only=False)
        logger.info("Extractor update run: %s", report)
    except Exception as exc:
        logger.warning("Scheduled extractor update skipped: %s", exc)


async def on_startup(ctx: dict[str, Any]) -> None:
    settings = load_settings()
    ensure_temp_root(settings.temp_root_dir)
    ffmpeg_status = detect_ffmpeg(settings.ffmpeg_location)
    ctx["settings"] = settings
    ctx["ffmpeg_status"] = ffmpeg_status
    ctx["redis"] = Redis.from_url(settings.redis_url, decode_responses=True)
    if not ffmpeg_status.ffmpeg_available:
        logger.error("ARQ Worker started without FFmpeg — video merge and MP3/M4A extraction will fail.")


async def on_shutdown(ctx: dict[str, Any]) -> None:
    redis = ctx.get("redis")
    if redis is not None:
        await redis.aclose()


class WorkerSettings:
    functions = [process_media_job]
    cron_jobs = [
        cron(cleanup_expired_jobs_cron, minute={0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55}),
        cron(update_extractors_cron, weekday="sun", hour=3, minute=30),
    ]
    on_startup = on_startup
    on_shutdown = on_shutdown
    redis_settings = RedisSettings.from_dsn(load_settings().redis_url)
    max_jobs = 4
    job_timeout = 900
