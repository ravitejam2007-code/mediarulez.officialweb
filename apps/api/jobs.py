from __future__ import annotations

import asyncio
import json
import secrets
import time
from pathlib import Path
from typing import Any

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings
from redis.asyncio import Redis

from .cleanup import create_request_workspace, remove_workspace
from .config import FfmpegStatus, Settings
from .errors import ApiError
from .extractor import download_media


class JobStore:
    """Coordinates job metadata, Redis/ARQ enqueueing, one-time tokens, and optional local dev fallback."""

    def __init__(self, settings: Settings, ffmpeg_status: FfmpegStatus) -> None:
        self.settings = settings
        self.ffmpeg_status = ffmpeg_status
        self.redis: Redis | None = None
        self.arq_pool: ArqRedis | None = None
        self.queue_mode: str = "uninitialized"
        self._mem_lock = asyncio.Lock()
        self._mem_jobs: dict[str, dict[str, Any]] = {}
        self._mem_tokens: dict[str, str] = {}
        self._mem_tasks: set[asyncio.Task[None]] = set()

    async def startup(self) -> None:
        try:
            redis_client = Redis.from_url(self.settings.redis_url, decode_responses=True)
            await asyncio.wait_for(redis_client.ping(), timeout=2.5)
            arq_pool = await create_pool(RedisSettings.from_dsn(self.settings.redis_url))
            self.redis = redis_client
            self.arq_pool = arq_pool
            self.queue_mode = "redis+arq"
        except Exception as exc:
            if not self.settings.allow_memory_fallback:
                raise RuntimeError(f"Redis/ARQ unavailable and fallback disabled: {exc}") from exc
            self.redis = None
            self.arq_pool = None
            self.queue_mode = "memory-fallback"

    async def shutdown(self) -> None:
        for task in list(self._mem_tasks):
            task.cancel()
        if self.arq_pool is not None:
            await self.arq_pool.aclose()
        if self.redis is not None:
            await self.redis.aclose()

    def _job_key(self, job_id: str) -> str:
        return f"mr:job:{job_id}"

    def _token_key(self, job_id: str) -> str:
        return f"mr:token:{job_id}"

    def _ttl(self) -> int:
        return self.settings.temp_ttl_seconds + 300

    async def save_job(self, record: dict[str, Any]) -> None:
        job_id = record["job_id"]
        if self.redis is not None:
            await self.redis.set(self._job_key(job_id), json.dumps(record), ex=self._ttl())
            return
        async with self._mem_lock:
            self._mem_jobs[job_id] = dict(record)

    async def get_job(self, job_id: str) -> dict[str, Any] | None:
        if self.redis is not None:
            raw = await self.redis.get(self._job_key(job_id))
            if not raw:
                return None
            return json.loads(raw)
        async with self._mem_lock:
            rec = self._mem_jobs.get(job_id)
            return dict(rec) if rec else None

    async def issue_one_time_token(self, job_id: str) -> str:
        token = secrets.token_urlsafe(24)
        if self.redis is not None:
            await self.redis.set(self._token_key(job_id), token, ex=self.settings.temp_ttl_seconds)
        else:
            async with self._mem_lock:
                self._mem_tokens[job_id] = token
        return token

    async def consume_one_time_token(self, job_id: str, presented_token: str) -> dict[str, Any]:
        if not presented_token:
            raise ApiError(403, "INVALID_DOWNLOAD_TOKEN", "Missing one-time download token.")

        record = await self.get_job(job_id)
        if not record:
            raise ApiError(404, "JOB_NOT_FOUND", "Download job does not exist or has expired.")

        if record.get("status") != "completed":
            raise ApiError(409, "JOB_NOT_READY", "This download job is not finished processing yet.")

        if self.redis is not None:
            stored = await self.redis.getdel(self._token_key(job_id))
            if stored is None:
                raise ApiError(
                    410,
                    "DOWNLOAD_LINK_USED",
                    "This one-time download link has already been used or expired. Re-fetch to start a new job.",
                )
            if not secrets.compare_digest(stored, presented_token):
                # Restore token only if wrong token was supplied before expiry
                await self.redis.set(self._token_key(job_id), stored, ex=self.settings.temp_ttl_seconds)
                raise ApiError(403, "INVALID_DOWNLOAD_TOKEN", "Invalid download token.")
            record["downloaded"] = True
            await self.save_job(record)
            return record

        async with self._mem_lock:
            mem_rec = self._mem_jobs.get(job_id)
            if not mem_rec:
                raise ApiError(404, "JOB_NOT_FOUND", "Download job does not exist or has expired.")
            expected = self._mem_tokens.get(job_id)
            if expected is None:
                raise ApiError(
                    410,
                    "DOWNLOAD_LINK_USED",
                    "This one-time download link has already been used or expired. Re-fetch to start a new job.",
                )
            if not secrets.compare_digest(str(expected), presented_token):
                raise ApiError(403, "INVALID_DOWNLOAD_TOKEN", "Invalid download token.")
            self._mem_tokens.pop(job_id, None)
            mem_rec["downloaded"] = True
            return dict(mem_rec)

    async def enqueue_job(self, payload: dict[str, Any]) -> dict[str, Any]:
        job_id = f"job_{secrets.token_hex(8)}"
        now = time.time()
        record: dict[str, Any] = {
            "job_id": job_id,
            "status": "queued",
            "progress": 5,
            "stage": "Queued for processing...",
            "url": payload["url"],
            "category": payload.get("category", "video"),
            "format": payload.get("format", "original"),
            "quality": payload.get("quality", "best"),
            "format_id": payload.get("format_id"),
            "item_index": payload.get("item_index"),
            "created_at": now,
            "expires_at": now + self.settings.temp_ttl_seconds,
            "filename": None,
            "media_type": None,
            "ext": None,
            "size_bytes": None,
            "extractor": None,
            "error": None,
            "downloaded": False,
        }
        await self.save_job(record)

        if self.arq_pool is not None:
            await self.arq_pool.enqueue_job("process_media_job", job_id, payload, _job_id=job_id)
        else:
            task = asyncio.create_task(self._run_local_job(job_id, payload))
            self._mem_tasks.add(task)
            task.add_done_callback(self._mem_tasks.discard)

        return self.public_job_view(record)

    async def _run_local_job(self, job_id: str, payload: dict[str, Any]) -> None:
        workspace_dir = create_request_workspace(self.settings.temp_root_dir)
        record = await self.get_job(job_id) or {"job_id": job_id}
        try:
            record.update(status="processing", progress=25, stage="Fetching remote media streams...")
            await self.save_job(record)

            result = await download_media(
                url=payload["url"],
                category=payload.get("category", "video"),
                requested_format=payload.get("format", "original"),
                requested_quality=payload.get("quality", "best"),
                item_index=payload.get("item_index"),
                workspace_dir=workspace_dir,
                settings=self.settings,
                ffmpeg_status=self.ffmpeg_status,
            )

            token = await self.issue_one_time_token(job_id)
            record.update(
                status="completed",
                progress=100,
                stage="Ready for download",
                filename=result.filename,
                media_type=result.media_type,
                ext=result.ext,
                size_bytes=result.size_bytes,
                extractor=result.extractor,
                _file_path=str(result.file_path),
                _workspace_dir=str(workspace_dir),
                _public_token=token,
            )
            await self.save_job(record)
        except ApiError as exc:
            remove_workspace(workspace_dir)
            record.update(
                status="failed",
                progress=0,
                stage="Failed",
                error={"code": exc.code, "detail": exc.detail},
            )
            await self.save_job(record)
        except Exception as exc:
            remove_workspace(workspace_dir)
            record.update(
                status="failed",
                progress=0,
                stage="Failed",
                error={"code": "JOB_FAILED", "detail": str(exc) or "Background processing failed."},
            )
            await self.save_job(record)

    @staticmethod
    def public_job_view(record: dict[str, Any]) -> dict[str, Any]:
        download_url = None
        token = record.get("_public_token")
        if record.get("status") == "completed" and not record.get("downloaded") and token:
            download_url = f"/api/jobs/{record['job_id']}/download?token={token}"
        return {
            "job_id": record["job_id"],
            "status": record["status"],
            "progress": record.get("progress", 0),
            "stage": record.get("stage", ""),
            "filename": record.get("filename"),
            "media_type": record.get("media_type"),
            "ext": record.get("ext"),
            "size_bytes": record.get("size_bytes"),
            "extractor": record.get("extractor"),
            "download_url": download_url,
            "downloaded": bool(record.get("downloaded", False)),
            "expires_at": record.get("expires_at"),
            "error": record.get("error"),
        }
