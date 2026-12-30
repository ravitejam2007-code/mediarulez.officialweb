from __future__ import annotations

import os
import time
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from apps.api import cleanup, extractor
from apps.api.config import Settings
from apps.api.main import create_app
from apps.api.security import (
    ascii_header_filename,
    build_content_disposition,
    sanitize_filename,
    validate_public_url,
)
from apps.api.updater import get_installed_versions


def _test_settings(
    tmp_path: Path,
    ffmpeg_loc: str = "none",
    *,
    inspect_limit: int = 20,
    jobs_limit: int = 10,
    extra_blocked: list[str] | None = None,
) -> Settings:
    blocklist_file = tmp_path / "blocklist.json"
    blocklist_file.write_text(
        '{"blocked_domains":["dmca-blocked.example"],"blocked_url_patterns":["/blocked-post/"]}',
        encoding="utf-8",
    )
    return Settings(
        api_host="127.0.0.1",
        api_port=8000,
        allowed_origins=["http://localhost:5173"],
        redis_url="redis://127.0.0.1:6399/0",
        allow_memory_fallback=True,
        trust_proxy_headers=False,
        max_duration_seconds=3600,
        max_file_size_mb=500,
        rate_limit_inspect_per_minute=inspect_limit,
        rate_limit_jobs_per_minute=jobs_limit,
        temp_ttl_seconds=900,
        temp_cleanup_interval_seconds=60,
        temp_root_dir=tmp_path / "jobs",
        blocklist_file=blocklist_file,
        blocklist_domains=extra_blocked or [],
        ffmpeg_location=ffmpeg_loc,
    )


def test_ssrf_and_url_validation() -> None:
    for bad in [
        "file:///etc/passwd",
        "ftp://example.com/clip.mp4",
        "http://127.0.0.1:8000/api/health",
        "http://localhost:5173/",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.1/internal.mp4",
        "http://192.168.1.25/video.mp4",
        "https://metadata.google.internal/computeMetadata/v1/",
    ]:
        try:
            validate_public_url(bad, resolve_dns=True)
            raise AssertionError(f"Expected SSRF/URL rejection for {bad}")
        except Exception as exc:
            assert getattr(exc, "code", None) in ("INVALID_URL", "SSRF_BLOCKED")

    fake_private_dns = [(2, 1, 6, "", ("172.16.0.12", 443))]
    with patch("socket.getaddrinfo", return_value=fake_private_dns):
        try:
            validate_public_url("https://rebind.example.com/media.mp4", resolve_dns=True)
            raise AssertionError("Expected SSRF_BLOCKED on private DNS resolution")
        except Exception as exc:
            assert getattr(exc, "code", None) == "SSRF_BLOCKED"

    fake_public_dns = [(2, 1, 6, "", ("93.184.216.34", 443))]
    with patch("socket.getaddrinfo", return_value=fake_public_dns):
        assert (
            validate_public_url("https://cdn.example.com/media.mp4", resolve_dns=True)
            == "https://cdn.example.com/media.mp4"
        )


def test_cross_platform_filename_sanitization_and_headers() -> None:
    assert sanitize_filename('Ultra: <4K> "Clip" | v2?.mp4') == "Ultra-4K-Clip-v2.mp4"
    assert sanitize_filename("CON.mp4") == "mediarulez-media.mp4"
    cd = build_content_disposition("Demo 🔥 — Clip.mp4")
    assert 'filename="Demo-Clip.mp4"' in cd
    assert "filename*=UTF-8''" in cd
    assert ascii_header_filename("🎵🔥.mp3") == "mediarulez-media.mp3"


def test_health_reports_missing_ffmpeg_and_blocks_merge(tmp_path: Path) -> None:
    app = create_app(_test_settings(tmp_path, ffmpeg_loc="none"))
    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "degraded"
        assert body["ffmpeg_available"] is False
        assert body["queue_mode"] == "memory-fallback"

        with patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]):
            dl_res = client.post(
                "/api/jobs",
                json={
                    "url": "https://video.example.com/watch?v=123",
                    "category": "video",
                    "format": "mp4",
                    "quality": "1080p",
                },
            )
            assert dl_res.status_code == 503
            assert dl_res.json()["code"] == "FFMPEG_MISSING"


def test_cors_exposes_content_disposition(tmp_path: Path) -> None:
    app = create_app(_test_settings(tmp_path, ffmpeg_loc="none"))
    with TestClient(app) as client:
        preflight = client.options(
            "/api/download",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "Content-Type",
            },
        )
        assert preflight.status_code == 200
        assert "POST" in preflight.headers.get("access-control-allow-methods", "")

        actual = client.get("/api/health", headers={"Origin": "http://localhost:5173"})
        assert actual.status_code == 200
        exposed = actual.headers.get("access-control-expose-headers", "")
        assert "Content-Disposition" in exposed


def test_inspect_metadata_shape_and_takedown_blocklist(tmp_path: Path) -> None:
    app = create_app(_test_settings(tmp_path, ffmpeg_loc="none"))

    class MetaYDL:
        def __init__(self, _opts: dict) -> None:
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def extract_info(self, url: str, download: bool = False):
            return {
                "extractor_key": "Youtube",
                "title": "Demo Song",
                "uploader": "Mediarulez Studio",
                "thumbnail": "https://i.ytimg.com/vi/abc/maxresdefault.jpg",
                "duration": 252,
                "formats": [
                    {"format_id": "137", "vcodec": "avc1", "acodec": "none", "height": 1080, "ext": "mp4"},
                    {"format_id": "18", "vcodec": "avc1", "acodec": "mp4a", "height": 360, "ext": "mp4"},
                    {"format_id": "140", "vcodec": "none", "acodec": "mp4a", "abr": 128, "ext": "m4a"},
                ],
            }

    with (
        patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]),
        patch.object(extractor.yt_dlp, "YoutubeDL", MetaYDL),
        TestClient(app) as client,
    ):
        blocked = client.post("/api/inspect", json={"url": "https://sub.dmca-blocked.example/video"})
        assert blocked.status_code == 451
        assert blocked.json()["code"] == "TAKEDOWN_BLOCKED"

        ok = client.post("/api/inspect", json={"url": "https://youtu.be/abc123def45"})
        assert ok.status_code == 200
        data = ok.json()
        assert data["platform"] == "YouTube"
        assert data["author"] == "Mediarulez Studio"
        assert data["duration_label"] == "4:12"
        modes = {item["quality"]: item["mode"] for item in data["items"] if item["kind"] == "video"}
        assert modes["1080p"] == "job"
        assert modes["360p"] == "direct"


def test_async_job_polling_one_time_download_and_cleanup(tmp_path: Path) -> None:
    fake_ffmpeg = tmp_path / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    fake_ffmpeg.write_bytes(b"fake-ffmpeg")
    settings = _test_settings(tmp_path, ffmpeg_loc=str(fake_ffmpeg))
    app = create_app(settings)

    captured_opts: dict = {}

    class FakeYoutubeDL:
        def __init__(self, opts: dict) -> None:
            captured_opts.update(opts)

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def extract_info(self, url: str, download: bool = False):
            out_dir = Path(captured_opts["outtmpl"]).parent
            out_file = out_dir / "Sample-1080p.mp4"
            out_file.write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"\x01" * 256)
            return {"title": "Sample Video 1080p", "duration": 42}

    with (
        patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]),
        patch.object(extractor.yt_dlp, "YoutubeDL", FakeYoutubeDL),
        TestClient(app) as client,
    ):
        created = client.post(
            "/api/jobs",
            json={
                "url": "https://video.example.com/watch?v=abc",
                "category": "video",
                "format": "mp4",
                "quality": "1080p",
            },
        )
        assert created.status_code == 202
        job_id = created.json()["job_id"]

        polled = None
        for _ in range(40):
            res = client.get(f"/api/jobs/{job_id}")
            assert res.status_code == 200
            polled = res.json()
            if polled["status"] in ("completed", "failed"):
                break
            time.sleep(0.05)

        assert polled is not None
        assert polled["status"] == "completed"
        dl_url = polled["download_url"]
        assert dl_url

        file_resp = client.get(dl_url)
        assert file_resp.status_code == 200
        assert file_resp.content.startswith(b"\x00\x00\x00\x18ftypmp42")
        assert list(settings.temp_root_dir.iterdir()) == []

        # Second use of one-time download link must be rejected with 410 Gone
        reused = client.get(dl_url)
        assert reused.status_code == 410
        assert reused.json()["code"] == "DOWNLOAD_LINK_USED"


def test_rate_limiting_and_ttl_cleanup_sweep(tmp_path: Path) -> None:
    app = create_app(_test_settings(tmp_path, ffmpeg_loc="none", inspect_limit=2))
    with (
        patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]),
        patch.object(extractor, "_inspect_with_yt_dlp", side_effect=extractor._map_extractor_error("HTTP Error 404")),
        TestClient(app) as client,
    ):
        r1 = client.post("/api/inspect", json={"url": "https://video.example.com/1"})
        r2 = client.post("/api/inspect", json={"url": "https://video.example.com/2"})
        r3 = client.post("/api/inspect", json={"url": "https://video.example.com/3"})
        assert r1.status_code == 404
        assert r2.status_code == 404
        assert r3.status_code == 429
        assert r3.json()["code"] == "RATE_LIMITED"
        assert r3.headers.get("retry-after") == "60"

    stale_dir = tmp_path / "jobs" / "stale-job-id"
    stale_dir.mkdir(parents=True, exist_ok=True)
    stale_file = stale_dir / "old.tmp"
    stale_file.write_bytes(b"temp")
    old_time = time.time() - 1200
    os.utime(stale_file, (old_time, old_time))
    os.utime(stale_dir, (old_time, old_time))

    removed = cleanup.purge_expired_workspaces(tmp_path / "jobs", ttl_seconds=900)
    assert removed == 1
    assert not stale_dir.exists()


def test_structured_error_distinguishes_drm_bot_private_duration_and_updater(tmp_path: Path) -> None:
    app = create_app(_test_settings(tmp_path, ffmpeg_loc="none"))

    class ErrorYDL:
        def __init__(self, _opts: dict) -> None:
            pass

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

        def extract_info(self, url: str, download: bool = False):
            if "drm" in url:
                raise extractor.yt_dlp.utils.DownloadError("ERROR: This video is DRM protected")
            if "bot" in url:
                raise extractor.yt_dlp.utils.DownloadError("ERROR: Sign in to confirm you're not a bot.")
            if "private" in url:
                raise extractor.yt_dlp.utils.DownloadError("ERROR: Private video. Sign in if granted access.")
            return {"title": "Too Long", "duration": 7200}

    with (
        patch("socket.getaddrinfo", return_value=[(2, 1, 6, "", ("93.184.216.34", 443))]),
        patch.object(extractor.yt_dlp, "YoutubeDL", ErrorYDL),
        TestClient(app) as client,
    ):
        assert client.post("/api/inspect", json={"url": "https://video.example.com/drm"}).json()["code"] == "DRM_NOT_SUPPORTED"
        assert client.post("/api/inspect", json={"url": "https://video.example.com/bot"}).json()["code"] == "UPSTREAM_BLOCKED"
        assert client.post("/api/inspect", json={"url": "https://video.example.com/private"}).json()["code"] == "UNSUPPORTED_OR_PRIVATE"
        assert client.post("/api/inspect", json={"url": "https://video.example.com/long"}).json()["code"] == "MEDIA_TOO_LONG"

    versions = get_installed_versions()
    assert "yt-dlp" in versions and "gallery-dl" in versions
