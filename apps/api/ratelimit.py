from __future__ import annotations

import asyncio
import time
from collections import deque

from fastapi import Request
from fastapi.responses import JSONResponse
from redis.asyncio import Redis

from .config import Settings
from .errors import ApiError


def get_client_ip(request: Request, trust_proxy_headers: bool) -> str:
    if trust_proxy_headers:
        forwarded = request.headers.get("x-forwarded-for", "").strip()
        if forwarded:
            return forwarded.split(",")[0].strip()
        real_ip = request.headers.get("x-real-ip", "").strip()
        if real_ip:
            return real_ip
    return request.client.host if request.client else "unknown"


class RateLimiter:
    """Sliding/fixed window per-IP rate limiter backed by Redis with safe local fallback."""

    def __init__(self, settings: Settings, redis_client: Redis | None = None) -> None:
        self.settings = settings
        self.redis = redis_client
        self._lock = asyncio.Lock()
        self._memory_buckets: dict[str, deque[float]] = {}

    async def check_limit(self, client_ip: str, bucket: str, max_requests: int, window_seconds: int = 60) -> None:
        if self.redis is not None:
            try:
                now_window = int(time.time() // window_seconds)
                key = f"mr:rl:{bucket}:{client_ip}:{now_window}"
                count = await self.redis.incr(key)
                if count == 1:
                    await self.redis.expire(key, window_seconds + 2)
                if count > max_requests:
                    raise ApiError(
                        429,
                        "RATE_LIMITED",
                        f"Rate limit exceeded ({max_requests} requests/min). Please wait briefly and try again.",
                    )
                return
            except ApiError:
                raise
            except Exception:
                if not self.settings.allow_memory_fallback:
                    raise ApiError(
                        503,
                        "RATE_LIMIT_UNAVAILABLE",
                        "Rate-limit backend (Redis) is currently unavailable.",
                    )

        # In-memory sliding window fallback for single-node local dev / unit tests
        now = time.monotonic()
        cutoff = now - window_seconds
        async with self._lock:
            dq = self._memory_buckets.setdefault(f"{bucket}:{client_ip}", deque())
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= max_requests:
                raise ApiError(
                    429,
                    "RATE_LIMITED",
                    f"Rate limit exceeded ({max_requests} requests/min). Please wait briefly and try again.",
                )
            dq.append(now)


def rate_limit_error_response(exc: ApiError) -> JSONResponse:
    return JSONResponse(
        status_code=exc.status_code,
        content={"code": exc.code, "detail": exc.detail},
        headers={"Retry-After": "60"},
    )
