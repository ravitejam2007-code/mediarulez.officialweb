from __future__ import annotations

import os
import shutil
import tempfile
from dataclasses import dataclass
from pathlib import Path
from dotenv import load_dotenv

API_DIR = Path(__file__).resolve().parent
load_dotenv(API_DIR / ".env")


def _parse_int(name: str, default: int) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _parse_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in ("1", "true", "yes", "on")


def _parse_csv(raw: str, defaults: list[str] | None = None) -> list[str]:
    if not raw.strip():
        return list(defaults or [])
    return [item.strip() for item in raw.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    api_host: str
    api_port: int
    allowed_origins: list[str]
    redis_url: str
    allow_memory_fallback: bool
    trust_proxy_headers: bool
    max_duration_seconds: int
    max_file_size_mb: int
    rate_limit_inspect_per_minute: int
    rate_limit_jobs_per_minute: int
    temp_ttl_seconds: int
    temp_cleanup_interval_seconds: int
    temp_root_dir: Path
    blocklist_file: Path
    blocklist_domains: list[str]
    ffmpeg_location: str

    @property
    def max_file_size_bytes(self) -> int:
        return self.max_file_size_mb * 1024 * 1024


def load_settings() -> Settings:
    raw_temp = os.getenv("TEMP_ROOT_DIR", "").strip()
    temp_root = Path(raw_temp) if raw_temp else Path(tempfile.gettempdir()) / "mediarulez-api-jobs"

    raw_blocklist = os.getenv("BLOCKLIST_FILE", "").strip()
    blocklist_file = Path(raw_blocklist) if raw_blocklist else API_DIR / "blocklist.json"

    default_origins = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
        "http://localhost:3000",
    ]
    return Settings(
        api_host=os.getenv("MEDIARULEZ_API_HOST", "127.0.0.1").strip() or "127.0.0.1",
        api_port=_parse_int("MEDIARULEZ_API_PORT", 8000),
        allowed_origins=_parse_csv(os.getenv("ALLOWED_ORIGINS", ""), default_origins),
        redis_url=os.getenv("REDIS_URL", "redis://127.0.0.1:6379/0").strip() or "redis://127.0.0.1:6379/0",
        allow_memory_fallback=_parse_bool("ALLOW_MEMORY_FALLBACK", True),
        trust_proxy_headers=_parse_bool("TRUST_PROXY_HEADERS", False),
        max_duration_seconds=max(60, _parse_int("MAX_DURATION_SECONDS", 3600)),
        max_file_size_mb=max(10, _parse_int("MAX_FILE_SIZE_MB", 500)),
        rate_limit_inspect_per_minute=max(1, _parse_int("RATE_LIMIT_INSPECT_PER_MINUTE", 20)),
        rate_limit_jobs_per_minute=max(1, _parse_int("RATE_LIMIT_JOBS_PER_MINUTE", 10)),
        temp_ttl_seconds=max(60, _parse_int("TEMP_TTL_SECONDS", 900)),
        temp_cleanup_interval_seconds=max(15, _parse_int("TEMP_CLEANUP_INTERVAL_SECONDS", 60)),
        temp_root_dir=temp_root,
        blocklist_file=blocklist_file,
        blocklist_domains=_parse_csv(os.getenv("BLOCKLIST_DOMAINS", "")),
        ffmpeg_location=os.getenv("FFMPEG_LOCATION", "").strip(),
    )


@dataclass(frozen=True)
class FfmpegStatus:
    ffmpeg_available: bool
    ffprobe_available: bool
    ffmpeg_path: str | None
    ffprobe_path: str | None


def detect_ffmpeg(ffmpeg_location: str = "") -> FfmpegStatus:
    """Resolve ffmpeg/ffprobe from FFMPEG_LOCATION, system PATH, or bundled static_ffmpeg."""
    if ffmpeg_location.lower() == "none":
        return FfmpegStatus(False, False, None, None)

    if ffmpeg_location:
        target = Path(ffmpeg_location)
        if target.is_file():
            probe = target.parent / ("ffprobe.exe" if os.name == "nt" else "ffprobe")
            return FfmpegStatus(
                ffmpeg_available=True,
                ffprobe_available=probe.is_file() or bool(shutil.which("ffprobe")),
                ffmpeg_path=str(target),
                ffprobe_path=str(probe) if probe.is_file() else shutil.which("ffprobe"),
            )
        if target.is_dir():
            ffmpeg_bin = target / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
            ffprobe_bin = target / ("ffprobe.exe" if os.name == "nt" else "ffprobe")
            if ffmpeg_bin.is_file():
                return FfmpegStatus(
                    ffmpeg_available=True,
                    ffprobe_available=ffprobe_bin.is_file(),
                    ffmpeg_path=str(ffmpeg_bin),
                    ffprobe_path=str(ffprobe_bin) if ffprobe_bin.is_file() else None,
                )

    sys_ffmpeg = shutil.which("ffmpeg")
    sys_ffprobe = shutil.which("ffprobe")
    if sys_ffmpeg:
        return FfmpegStatus(
            ffmpeg_available=True,
            ffprobe_available=bool(sys_ffprobe),
            ffmpeg_path=sys_ffmpeg,
            ffprobe_path=sys_ffprobe,
        )

    try:
        import static_ffmpeg  # type: ignore

        static_ffmpeg.add_paths(weak=True)
        bundled_ffmpeg = shutil.which("ffmpeg")
        bundled_ffprobe = shutil.which("ffprobe")
        if bundled_ffmpeg:
            return FfmpegStatus(
                ffmpeg_available=True,
                ffprobe_available=bool(bundled_ffprobe),
                ffmpeg_path=bundled_ffmpeg,
                ffprobe_path=bundled_ffprobe,
            )
    except Exception:
        pass

    return FfmpegStatus(False, False, None, None)
