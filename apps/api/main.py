from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Iterator

from fastapi import BackgroundTasks, FastAPI, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from .blocklist import assert_not_takedown_blocked
from .cleanup import (
    create_request_workspace,
    ensure_temp_root,
    periodic_cleanup_loop,
    purge_expired_workspaces,
    remove_workspace,
)
from .config import FfmpegStatus, Settings, detect_ffmpeg, load_settings
from .errors import ApiError, register_exception_handlers
from .extractor import download_media, inspect_media, is_gallery_dl_available
from .jobs import JobStore
from .ratelimit import RateLimiter, get_client_ip
from .security import ascii_header_filename, build_content_disposition, validate_public_url
from .updater import get_installed_versions

logger = logging.getLogger("mediarulez.api")


class InspectRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)


class DownloadRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    category: str = Field(default="video")
    format: str = Field(default="original")
    quality: str = Field(default="best")
    format_id: str | None = Field(default=None)
    item_index: int | None = Field(default=None, ge=1)


def _stream_file_chunks(file_path: Path, chunk_size: int = 128 * 1024) -> Iterator[bytes]:
    with file_path.open("rb") as fh:
        while True:
            chunk = fh.read(chunk_size)
            if not chunk:
                break
            yield chunk


def create_app(custom_settings: Settings | None = None) -> FastAPI:
    settings = custom_settings or load_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI):
        ensure_temp_root(settings.temp_root_dir)
        purge_expired_workspaces(settings.temp_root_dir, settings.temp_ttl_seconds)

        ffmpeg_status: FfmpegStatus = detect_ffmpeg(settings.ffmpeg_location)
        app_instance.state.ffmpeg_status = ffmpeg_status
        if not ffmpeg_status.ffmpeg_available:
            logger.error(
                "FFmpeg binary not found on PATH or FFMPEG_LOCATION. "
                "Video merging (1080p+) and MP3/M4A audio extraction will return FFMPEG_MISSING."
            )

        job_store = JobStore(settings, ffmpeg_status)
        await job_store.startup()
        app_instance.state.job_store = job_store
        app_instance.state.rate_limiter = RateLimiter(settings, job_store.redis)

        sweep_task = asyncio.create_task(
            periodic_cleanup_loop(
                settings.temp_root_dir,
                settings.temp_ttl_seconds,
                settings.temp_cleanup_interval_seconds,
            )
        )
        try:
            yield
        finally:
            sweep_task.cancel()
            try:
                await sweep_task
            except asyncio.CancelledError:
                pass
            await job_store.shutdown()

    app = FastAPI(
        title="Mediarulez API",
        version="2.0.0",
        description="Standalone media inspection, ARQ job queue, and streaming service for Mediarulez.",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.ffmpeg_status = detect_ffmpeg(settings.ffmpeg_location)
    app.state.job_store = JobStore(settings, app.state.ffmpeg_status)
    app.state.rate_limiter = RateLimiter(settings, None)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
        expose_headers=[
            "Content-Disposition",
            "Content-Length",
            "X-Mediarulez-Filename",
            "X-Mediarulez-Extractor",
        ],
    )

    register_exception_handlers(app)

    async def _enforce_rate_limit(request: Request, bucket: str, limit: int) -> None:
        limiter: RateLimiter = app.state.rate_limiter
        ip = get_client_ip(request, settings.trust_proxy_headers)
        await limiter.check_limit(ip, bucket, limit)

    @app.get("/api/health")
    async def health() -> dict:
        ffmpeg_status: FfmpegStatus = app.state.ffmpeg_status
        job_store: JobStore = app.state.job_store
        warnings: list[str] = []
        if not ffmpeg_status.ffmpeg_available:
            warnings.append(
                "FFmpeg binary missing on PATH or FFMPEG_LOCATION; 1080p+ merge and audio extraction require FFmpeg."
            )
        return {
            "status": "ok" if ffmpeg_status.ffmpeg_available else "degraded",
            "service": "mediarulez-api",
            "queue_mode": job_store.queue_mode,
            "ffmpeg_available": ffmpeg_status.ffmpeg_available,
            "ffprobe_available": ffmpeg_status.ffprobe_available,
            "ffmpeg_path": ffmpeg_status.ffmpeg_path,
            "yt_dlp_available": True,
            "gallery_dl_available": is_gallery_dl_available(),
            "extractor_versions": get_installed_versions(),
            "max_duration_seconds": settings.max_duration_seconds,
            "max_file_size_mb": settings.max_file_size_mb,
            "temp_ttl_seconds": settings.temp_ttl_seconds,
            "rate_limit_inspect_per_minute": settings.rate_limit_inspect_per_minute,
            "rate_limit_jobs_per_minute": settings.rate_limit_jobs_per_minute,
            "warnings": warnings,
        }

    @app.post("/api/inspect")
    async def inspect_endpoint(request: Request, payload: InspectRequest) -> dict:
        await _enforce_rate_limit(request, "inspect", settings.rate_limit_inspect_per_minute)
        ffmpeg_status: FfmpegStatus = app.state.ffmpeg_status
        return await inspect_media(payload.url, settings, ffmpeg_status)

    @app.get("/api/inspect")
    async def inspect_get_endpoint(
        request: Request,
        url: str = Query(..., min_length=1, max_length=2048),
    ) -> dict:
        await _enforce_rate_limit(request, "inspect", settings.rate_limit_inspect_per_minute)
        ffmpeg_status: FfmpegStatus = app.state.ffmpeg_status
        return await inspect_media(url, settings, ffmpeg_status)

    async def _run_direct_download(
        payload: DownloadRequest,
        background_tasks: BackgroundTasks,
    ) -> StreamingResponse:
        ffmpeg_status: FfmpegStatus = app.state.ffmpeg_status
        workspace_dir = create_request_workspace(settings.temp_root_dir)
        try:
            result = await download_media(
                url=payload.url,
                category=payload.category,
                requested_format=payload.format,
                requested_quality=payload.quality,
                item_index=payload.item_index,
                workspace_dir=workspace_dir,
                settings=settings,
                ffmpeg_status=ffmpeg_status,
            )
        except Exception:
            remove_workspace(workspace_dir)
            raise

        background_tasks.add_task(remove_workspace, workspace_dir)
        headers = {
            "Content-Disposition": build_content_disposition(result.filename),
            "Content-Length": str(result.size_bytes),
            "Cache-Control": "no-store",
            "X-Mediarulez-Filename": ascii_header_filename(result.filename),
            "X-Mediarulez-Extractor": result.extractor,
        }
        return StreamingResponse(
            _stream_file_chunks(result.file_path),
            media_type=result.media_type,
            headers=headers,
            background=background_tasks,
        )

    @app.post("/api/download")
    async def download_post_endpoint(
        request: Request,
        payload: DownloadRequest,
        background_tasks: BackgroundTasks,
    ) -> StreamingResponse:
        await _enforce_rate_limit(request, "download", settings.rate_limit_jobs_per_minute)
        return await _run_direct_download(payload, background_tasks)

    @app.get("/api/download")
    async def download_get_endpoint(
        request: Request,
        background_tasks: BackgroundTasks,
        url: str = Query(..., min_length=1, max_length=2048),
        category: str = Query(default="video"),
        format: str = Query(default="original"),
        quality: str = Query(default="best"),
        item_index: int | None = Query(default=None, ge=1),
    ) -> StreamingResponse:
        await _enforce_rate_limit(request, "download", settings.rate_limit_jobs_per_minute)
        return await _run_direct_download(
            DownloadRequest(
                url=url,
                category=category,
                format=format,
                quality=quality,
                item_index=item_index,
            ),
            background_tasks,
        )

    @app.post("/api/jobs", status_code=202)
    async def create_job_endpoint(request: Request, payload: DownloadRequest) -> dict:
        await _enforce_rate_limit(request, "jobs", settings.rate_limit_jobs_per_minute)
        safe_url = validate_public_url(payload.url)
        assert_not_takedown_blocked(safe_url, settings.blocklist_file, settings.blocklist_domains)

        cat = (payload.category or "video").strip().lower()
        if cat not in ("video", "audio", "image", "more"):
            raise ApiError(400, "INVALID_CATEGORY", "Category must be one of: video, audio, image, more.")

        ffmpeg_status: FfmpegStatus = app.state.ffmpeg_status
        if cat in ("video", "audio") and not ffmpeg_status.ffmpeg_available:
            raise ApiError(
                503,
                "FFMPEG_MISSING",
                "FFmpeg is not available on the server. Stream merging and audio conversion require FFmpeg.",
            )

        job_store: JobStore = app.state.job_store
        return await job_store.enqueue_job(
            {
                "url": safe_url,
                "category": cat,
                "format": payload.format,
                "quality": payload.quality,
                "format_id": payload.format_id,
                "item_index": payload.item_index,
            }
        )

    @app.get("/api/jobs/{job_id}")
    async def get_job_status_endpoint(job_id: str) -> dict:
        job_store: JobStore = app.state.job_store
        record = await job_store.get_job(job_id)
        if not record:
            raise ApiError(404, "JOB_NOT_FOUND", "Download job does not exist or has expired.")
        return job_store.public_job_view(record)

    @app.get("/api/jobs/{job_id}/download")
    async def download_job_result_endpoint(
        job_id: str,
        background_tasks: BackgroundTasks,
        token: str = Query(..., min_length=8),
    ) -> StreamingResponse:
        job_store: JobStore = app.state.job_store
        record = await job_store.consume_one_time_token(job_id, token)

        file_path_str = record.get("_file_path") or ""
        workspace_str = record.get("_workspace_dir") or ""
        file_path = Path(file_path_str)
        workspace_dir = Path(workspace_str) if workspace_str else file_path.parent

        if not file_path.is_file():
            remove_workspace(workspace_dir)
            raise ApiError(410, "FILE_EXPIRED", "Processed media file expired or was already removed.")

        size_bytes = file_path.stat().st_size
        filename = record.get("filename") or file_path.name
        media_type = record.get("media_type") or "application/octet-stream"
        extractor_name = record.get("extractor") or "worker"

        background_tasks.add_task(remove_workspace, workspace_dir)
        headers = {
            "Content-Disposition": build_content_disposition(filename),
            "Content-Length": str(size_bytes),
            "Cache-Control": "no-store",
            "X-Mediarulez-Filename": ascii_header_filename(filename),
            "X-Mediarulez-Extractor": extractor_name,
        }
        return StreamingResponse(
            _stream_file_chunks(file_path),
            media_type=media_type,
            headers=headers,
            background=background_tasks,
        )

    return app


app = create_app()
