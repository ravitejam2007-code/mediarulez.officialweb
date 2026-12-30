from __future__ import annotations

import asyncio
import html as html_lib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import zipfile
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx
from PIL import Image
import yt_dlp

from .blocklist import assert_not_takedown_blocked
from .config import FfmpegStatus, Settings
from .errors import ApiError
from .security import sanitize_filename, validate_public_url

BROWSER_USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36"
)

MIME_EXT_MAP = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/x-matroska": "mkv",
    "video/quicktime": "mov",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/flac": "flac",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/webm": "webm",
    "audio/ogg": "ogg",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
    "application/zip": "zip",
}

IMAGE_EXTS = {"png", "jpg", "jpeg", "webp", "gif", "avif", "bmp"}
VIDEO_EXTS = {"mp4", "webm", "mkv", "mov", "m4v", "avi"}
AUDIO_EXTS = {"mp3", "m4a", "flac", "wav", "aac", "ogg", "opus"}


@dataclass
class DownloadResult:
    file_path: Path
    filename: str
    media_type: str
    ext: str
    size_bytes: int
    extractor: str
    title: str


def _format_bytes(size: int | float | None) -> str:
    if not size or size <= 0:
        return "Stream"
    val = float(size)
    if val < 1024:
        return f"{int(val)} B"
    if val < 1024 * 1024:
        return f"{val / 1024:.1f} KB"
    return f"{val / (1024 * 1024):.1f} MB"


def _format_duration(seconds: int | float | None) -> str | None:
    if seconds is None or not isinstance(seconds, (int, float)) or seconds <= 0:
        return None
    total = int(round(seconds))
    mins, secs = divmod(total, 60)
    hours, mins = divmod(mins, 60)
    if hours > 0:
        return f"{hours}:{mins:02d}:{secs:02d}"
    return f"{mins}:{secs:02d}"


def _detect_platform(url: str, info: dict[str, Any] | None = None) -> str:
    if info:
        key = str(info.get("extractor_key") or info.get("extractor") or "").lower()
        if "youtube" in key:
            return "YouTube"
        if "instagram" in key:
            return "Instagram"
        if "twitter" in key:
            return "X / Twitter"
        if "facebook" in key:
            return "Facebook"
        if "tiktok" in key:
            return "TikTok"
        if "vimeo" in key:
            return "Vimeo"
    host = (urlsplit(url).hostname or "").lower()
    if "youtu" in host:
        return "YouTube"
    if "instagram.com" in host:
        return "Instagram"
    if host == "x.com" or host.endswith(".x.com") or "twitter.com" in host:
        return "X / Twitter"
    if "facebook.com" in host or "fb.watch" in host:
        return "Facebook"
    if "tiktok.com" in host:
        return "TikTok"
    if "vimeo.com" in host:
        return "Vimeo"
    return host.removeprefix("www.") or "Web Media"


def _resolve_gallery_dl_cmd() -> list[str] | None:
    venv_bin = Path(sys.executable).parent / ("gallery-dl.exe" if os.name == "nt" else "gallery-dl")
    if venv_bin.is_file():
        return [str(venv_bin)]
    which_bin = shutil.which("gallery-dl")
    if which_bin:
        return [which_bin]
    return [sys.executable, "-m", "gallery_dl"]


def is_gallery_dl_available() -> bool:
    cmd = _resolve_gallery_dl_cmd()
    if not cmd:
        return False
    try:
        proc = subprocess.run(
            [*cmd, "--version"],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            timeout=5,
            shell=False,
        )
        return proc.returncode == 0
    except Exception:
        return False


def _map_extractor_error(raw_message: str, default_code: str = "EXTRACTION_FAILED") -> ApiError:
    msg = (raw_message or "").strip()
    lower = msg.lower()

    if re.search(r"\b(drm|widevine|fairplay|playready|protected stream)\b", lower):
        return ApiError(
            403,
            "DRM_NOT_SUPPORTED",
            "DRM-protected media is not supported. Mediarulez only downloads publicly accessible, non-DRM media.",
        )

    if re.search(r"(sign in to confirm.*not a bot|anti[- ]?bot|captcha|verify you are human)", lower):
        return ApiError(
            502,
            "UPSTREAM_BLOCKED",
            "The source platform requested anti-bot verification. Mediarulez respects site protections and does not bypass bot checks.",
        )

    if re.search(
        r"(private video|private account|sign in to confirm|login required|members[- ]only|subscribers only|cookies required|requires authentication|paywall|this video is available to this channel)",
        lower,
    ):
        return ApiError(
            403,
            "UNSUPPORTED_OR_PRIVATE",
            "This media is private, account-gated, or behind a paywall. Only public, non-DRM links are supported.",
        )

    if re.search(r"(429|too many requests|rate[- ]limit)", lower):
        return ApiError(
            429,
            "UPSTREAM_RATE_LIMIT",
            "The upstream platform is temporarily rate-limiting requests. Wait briefly and try again.",
        )

    if re.search(r"(http error 403|\b403\b|forbidden|anti[- ]?bot|captcha)", lower):
        return ApiError(
            502,
            "UPSTREAM_BLOCKED",
            "The upstream source rejected access (HTTP 403 / bot check). Only unrestricted public URLs can be fetched.",
        )

    if re.search(r"(http error 404|\b404\b|video unavailable|has been removed|does not exist|not found)", lower):
        return ApiError(
            404,
            "MEDIA_UNAVAILABLE",
            "This media item is unavailable or was removed by its publisher.",
        )

    if "unsupported url" in lower:
        return ApiError(
            422,
            "UNSUPPORTED_URL",
            "This URL is not supported for automated extraction.",
        )

    if "ffmpeg" in lower and ("not installed" in lower or "not found" in lower):
        return ApiError(
            503,
            "FFMPEG_MISSING",
            "FFmpeg is missing on the server and is required for stream merging and audio extraction.",
        )

    return ApiError(422, default_code, msg or "Could not extract media from that URL.")


def _infer_ext(url: str, content_type: str = "", fallback: str = "bin") -> str:
    clean_ct = content_type.split(";")[0].strip().lower()
    if clean_ct in MIME_EXT_MAP:
        return MIME_EXT_MAP[clean_ct]
    path = urlsplit(url).path
    match = re.search(r"\.([a-zA-Z0-9]{2,5})$", path)
    if match:
        return match.group(1).lower()
    return fallback


def _guess_mime(ext: str, fallback: str = "application/octet-stream") -> str:
    lower = ext.lower().lstrip(".")
    for mime, mapped_ext in MIME_EXT_MAP.items():
        if mapped_ext == lower:
            return mime
    guessed, _ = mimetypes.guess_type(f"file.{lower}")
    return guessed or fallback


class _MediaHtmlParser(HTMLParser):
    def __init__(self, base_url: str) -> None:
        super().__init__()
        self.base_url = base_url
        self.title = ""
        self._in_title = False
        self.videos: list[str] = []
        self.audios: list[str] = []
        self.images: list[str] = []

    def _add_abs(self, target: list[str], raw: str | None) -> None:
        if not raw or raw.startswith(("data:", "blob:", "javascript:")):
            return
        resolved = urljoin(self.base_url, html_lib.unescape(raw.strip()))
        if resolved not in target:
            target.append(resolved)

    def handle_starttag(self, tag: str, attrs_list: list[tuple[str, str | None]]) -> None:
        tag = tag.lower()
        attrs = {k.lower(): (v or "") for k, v in attrs_list}
        if tag == "title":
            self._in_title = True
        elif tag == "meta":
            key = (attrs.get("property") or attrs.get("name") or "").lower()
            content = attrs.get("content", "")
            if key in ("og:video", "og:video:url", "og:video:secure_url", "twitter:player:stream"):
                self._add_abs(self.videos, content)
            elif key in ("og:audio", "og:audio:url", "og:audio:secure_url"):
                self._add_abs(self.audios, content)
            elif key in ("og:image", "og:image:url", "og:image:secure_url", "twitter:image"):
                self._add_abs(self.images, content)
            elif key in ("og:title", "twitter:title") and not self.title and content:
                self.title = content.strip()
        elif tag == "video":
            self._add_abs(self.videos, attrs.get("src"))
        elif tag == "audio":
            self._add_abs(self.audios, attrs.get("src"))
        elif tag == "source":
            src = attrs.get("src", "")
            mime = attrs.get("type", "").lower()
            if mime.startswith("audio/") or _infer_ext(src) in AUDIO_EXTS:
                self._add_abs(self.audios, src)
            else:
                self._add_abs(self.videos, src)
        elif tag == "img":
            srcset = attrs.get("srcset") or attrs.get("data-srcset") or ""
            if srcset:
                parts = [p.strip().split()[0] for p in srcset.split(",") if p.strip()]
                if parts:
                    self._add_abs(self.images, parts[-1])
                    return
            src = attrs.get("data-src") or attrs.get("data-original") or attrs.get("src") or ""
            if src and not src.lower().endswith(".svg"):
                self._add_abs(self.images, src)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title = (self.title + data).strip()


async def _ssrf_safe_fetch(
    url: str,
    *,
    method: str = "GET",
    timeout: float = 15.0,
    max_redirects: int = 5,
) -> httpx.Response:
    """Perform an HTTP request while validating every redirect hop against SSRF rules."""
    current = validate_public_url(url)
    async with httpx.AsyncClient(
        follow_redirects=False,
        timeout=httpx.Timeout(timeout),
        headers={"User-Agent": BROWSER_USER_AGENT},
    ) as client:
        for _ in range(max_redirects + 1):
            resp = await client.request(method, current)
            if resp.status_code in (301, 302, 303, 307, 308):
                location = resp.headers.get("location")
                await resp.aclose()
                if not location:
                    raise ApiError(502, "UPSTREAM_ERROR", "Upstream returned redirect without Location header.")
                current = validate_public_url(urljoin(str(resp.url), location))
                continue
            return resp
    raise ApiError(502, "TOO_MANY_REDIRECTS", "Target URL exceeded maximum safe redirect hops.")


def _yt_dlp_base_opts(ffmpeg_status: FfmpegStatus, settings: Settings) -> dict[str, Any]:
    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 15,
        "retries": 2,
        "max_filesize": settings.max_file_size_bytes,
    }
    if ffmpeg_status.ffmpeg_path:
        opts["ffmpeg_location"] = ffmpeg_status.ffmpeg_path
    if shutil.which("node"):
        opts["js_runtimes"] = {"node": {}}
    return opts


def _validate_info_guardrails(info: dict[str, Any], settings: Settings) -> None:
    if info.get("is_live") or info.get("live_status") == "is_live":
        raise ApiError(
            422,
            "LIVE_STREAM_UNSUPPORTED",
            "Live streams cannot be downloaded as finite files.",
        )
    duration = info.get("duration")
    if isinstance(duration, (int, float)) and duration > settings.max_duration_seconds:
        raise ApiError(
            413,
            "MEDIA_TOO_LONG",
            f"Video duration ({int(duration)}s) exceeds the {settings.max_duration_seconds}s safety limit.",
        )


def _inspect_with_yt_dlp(url: str, settings: Settings, ffmpeg_status: FfmpegStatus) -> dict[str, Any] | None:
    opts = _yt_dlp_base_opts(ffmpeg_status, settings)
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        msg = str(exc)
        if "unsupported url" in msg.lower():
            return None
        raise _map_extractor_error(msg) from exc
    except ApiError:
        raise
    except Exception:
        return None

    if not isinstance(info, dict):
        return None

    if "entries" in info and isinstance(info["entries"], list):
        entries = [e for e in info["entries"] if e]
        if not entries:
            return None
        info = entries[0]

    _validate_info_guardrails(info, settings)

    title = str(info.get("title") or "Mediarulez Media").strip()
    author = str(
        info.get("uploader")
        or info.get("channel")
        or info.get("creator")
        or info.get("uploader_id")
        or _detect_platform(url, info)
    ).strip()
    thumb = info.get("thumbnail")
    thumbnail_url = thumb if isinstance(thumb, str) and thumb.startswith(("http://", "https://")) else None
    platform = _detect_platform(url, info)
    duration = info.get("duration")
    formats = info.get("formats") or []
    items: list[dict[str, Any]] = []

    best_heights: dict[int, dict[str, Any]] = {}
    for fmt in formats:
        vcodec = fmt.get("vcodec") or "none"
        if vcodec == "none":
            continue
        h = int(fmt.get("height") or 0)
        if h <= 0:
            continue
        size = fmt.get("filesize") or fmt.get("filesize_approx") or 0
        if h not in best_heights or (fmt.get("ext") == "mp4" and best_heights[h].get("ext") != "mp4"):
            best_heights[h] = fmt
        elif size and size > (best_heights[h].get("filesize") or 0):
            best_heights[h] = fmt

    for height in sorted(best_heights.keys(), reverse=True)[:5]:
        fmt = best_heights[height]
        size_bytes = fmt.get("filesize") or fmt.get("filesize_approx")
        has_muxed_audio = (fmt.get("acodec") or "none") != "none"
        needs_merge = not has_muxed_audio or height >= 1080
        items.append(
            {
                "id": f"ytdlp-v-{height}",
                "kind": "video",
                "title": title,
                "ext": "mp4",
                "quality": f"{height}p",
                "size_bytes": size_bytes,
                "size_label": _format_bytes(size_bytes),
                "filename": sanitize_filename(f"{title}-{height}p.mp4"),
                "format_id": str(fmt.get("format_id") or height),
                "extractor": "yt-dlp",
                "mode": "job" if needs_merge else "direct",
                "requires_ffmpeg": needs_merge,
                "item_index": None,
            }
        )

    # Advertise standard extracted MP3 / M4A options whenever audio formats exist
    audio_formats = [f for f in formats if (f.get("acodec") or "none") != "none"]
    if audio_formats:
        best_audio = max(audio_formats, key=lambda f: float(f.get("abr") or 0))
        abr = int(round(float(best_audio.get("abr") or 192)))
        size_bytes = best_audio.get("filesize") or best_audio.get("filesize_approx")
        for codec in ("mp3", "m4a"):
            items.append(
                {
                    "id": f"ytdlp-a-{codec}",
                    "kind": "audio",
                    "title": title,
                    "ext": codec,
                    "quality": f"{abr}kbps",
                    "size_bytes": size_bytes,
                    "size_label": _format_bytes(size_bytes),
                    "filename": sanitize_filename(f"{title}.{codec}"),
                    "format_id": str(best_audio.get("format_id") or "bestaudio"),
                    "extractor": "yt-dlp",
                    "mode": "job",
                    "requires_ffmpeg": True,
                    "item_index": None,
                }
            )

    if thumbnail_url:
        thumb_ext = _infer_ext(thumbnail_url, "", "jpg")
        items.append(
            {
                "id": "ytdlp-img-thumb",
                "kind": "image",
                "title": title,
                "ext": thumb_ext,
                "quality": "Thumbnail",
                "size_bytes": None,
                "size_label": "Image",
                "filename": sanitize_filename(f"{title}-thumbnail.{thumb_ext}"),
                "format_id": "thumbnail",
                "extractor": "yt-dlp",
                "mode": "direct",
                "requires_ffmpeg": False,
                "item_index": None,
            }
        )

    if not items:
        return None

    return {
        "platform": platform,
        "title": title,
        "author": author,
        "thumbnail_url": thumbnail_url,
        "source_url": url,
        "extractor": "yt-dlp",
        "duration_seconds": duration,
        "duration_label": _format_duration(duration),
        "is_playlist_or_carousel": False,
        "ffmpeg_available": ffmpeg_status.ffmpeg_available,
        "items": items,
    }


def _inspect_with_gallery_dl(url: str, ffmpeg_status: FfmpegStatus) -> dict[str, Any] | None:
    cmd = _resolve_gallery_dl_cmd()
    if not cmd:
        return None
    try:
        proc = subprocess.run(
            [*cmd, "--dump-json", "--range", "1-12", "--", url],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=20,
            shell=False,
        )
    except Exception:
        return None

    if proc.returncode != 0 or not proc.stdout.strip():
        stderr_lower = (proc.stderr or "").lower()
        if any(k in stderr_lower for k in ("403", "private", "login", "unauthorized")):
            raise _map_extractor_error(proc.stderr, default_code="UNSUPPORTED_OR_PRIVATE")
        return None

    try:
        payload = json.loads(proc.stdout)
    except json.JSONDecodeError:
        return None

    items: list[dict[str, Any]] = []
    title = "Mediarulez Gallery"
    author = _detect_platform(url)
    thumbnail_url: str | None = None
    if isinstance(payload, list):
        for idx, entry in enumerate(payload, start=1):
            if isinstance(entry, list) and len(entry) >= 3 and isinstance(entry[2], dict):
                meta = entry[2]
                img_url = str(entry[1]) if isinstance(entry[1], str) else ""
                ext = str(meta.get("extension") or _infer_ext(img_url, "", "jpg")).lower()
                if idx == 1:
                    title = str(meta.get("title") or meta.get("description") or title)[:80]
                    raw_author = (
                        meta.get("author", {}).get("name")
                        if isinstance(meta.get("author"), dict)
                        else meta.get("uploader") or meta.get("username")
                    )
                    if isinstance(raw_author, str) and raw_author.strip():
                        author = raw_author.strip()
                    if img_url.startswith(("http://", "https://")):
                        thumbnail_url = img_url
                if ext in IMAGE_EXTS:
                    items.append(
                        {
                            "id": f"gdl-img-{idx}",
                            "kind": "image",
                            "title": f"{title} ({idx})" if len(payload) > 1 else title,
                            "ext": ext,
                            "quality": f"{meta.get('width', '')}x{meta.get('height', '')}".strip("x") or "Original",
                            "size_bytes": None,
                            "size_label": "Image",
                            "filename": sanitize_filename(f"{title}-{idx}.{ext}"),
                            "format_id": str(idx),
                            "extractor": "gallery-dl",
                            "mode": "direct",
                            "requires_ffmpeg": False,
                            "item_index": idx,
                        }
                    )

    if not items:
        return None

    return {
        "platform": _detect_platform(url),
        "title": title,
        "author": author,
        "thumbnail_url": thumbnail_url,
        "source_url": url,
        "extractor": "gallery-dl",
        "duration_seconds": None,
        "duration_label": None,
        "is_playlist_or_carousel": len(items) > 1,
        "ffmpeg_available": ffmpeg_status.ffmpeg_available,
        "items": items,
    }


async def _inspect_direct_or_html(url: str, settings: Settings, ffmpeg_status: FfmpegStatus) -> dict[str, Any]:
    resp = await _ssrf_safe_fetch(url, method="GET", timeout=12.0)
    try:
        if resp.status_code >= 400:
            raise _map_extractor_error(f"HTTP Error {resp.status_code}")

        final_url = str(resp.url)
        content_type = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
        content_length = resp.headers.get("content-length")
        size_bytes = int(content_length) if content_length and content_length.isdigit() else None
        if size_bytes and size_bytes > settings.max_file_size_bytes:
            raise ApiError(
                413,
                "FILE_TOO_LARGE",
                f"Remote file ({_format_bytes(size_bytes)}) exceeds the {settings.max_file_size_mb} MB cap.",
            )

        if content_type.startswith(("video/", "audio/", "image/")):
            kind = "video" if content_type.startswith("video/") else "audio" if content_type.startswith("audio/") else "image"
            ext = _infer_ext(final_url, content_type, "bin")
            slug = Path(urlsplit(final_url).path).stem or f"mediarulez-{kind}"
            title = slug.replace("-", " ").strip() or "Mediarulez Media"
            platform = _detect_platform(final_url)
            return {
                "platform": platform,
                "title": title,
                "author": platform,
                "thumbnail_url": final_url if kind == "image" else None,
                "source_url": final_url,
                "extractor": "direct-http",
                "duration_seconds": None,
                "duration_label": None,
                "is_playlist_or_carousel": False,
                "ffmpeg_available": ffmpeg_status.ffmpeg_available,
                "items": [
                    {
                        "id": f"direct-{kind}",
                        "kind": kind,
                        "title": title,
                        "ext": ext,
                        "quality": "Original",
                        "size_bytes": size_bytes,
                        "size_label": _format_bytes(size_bytes),
                        "filename": sanitize_filename(f"{slug}.{ext}"),
                        "format_id": "direct",
                        "extractor": "direct-http",
                        "mode": "direct",
                        "requires_ffmpeg": False,
                        "item_index": None,
                    }
                ],
            }

        body_text = resp.text[:512_000]
    finally:
        await resp.aclose()

    parser = _MediaHtmlParser(final_url)
    parser.feed(body_text)
    title = parser.title or "Web Media"
    platform = _detect_platform(final_url)

    items: list[dict[str, Any]] = []
    for idx, v_url in enumerate(parser.videos[:4], start=1):
        ext = _infer_ext(v_url, "", "mp4")
        items.append(
            {
                "id": f"html-v-{idx}",
                "kind": "video",
                "title": title,
                "ext": ext,
                "quality": "Embedded Video",
                "size_bytes": None,
                "size_label": "Stream",
                "filename": sanitize_filename(f"{title}-{idx}.{ext}"),
                "format_id": f"html:{idx}",
                "extractor": "direct-http",
                "mode": "direct",
                "requires_ffmpeg": False,
                "item_index": idx,
                "_resolved_url": v_url,
            }
        )
    for idx, a_url in enumerate(parser.audios[:4], start=1):
        ext = _infer_ext(a_url, "", "mp3")
        items.append(
            {
                "id": f"html-a-{idx}",
                "kind": "audio",
                "title": title,
                "ext": ext,
                "quality": "Embedded Audio",
                "size_bytes": None,
                "size_label": "Stream",
                "filename": sanitize_filename(f"{title}-{idx}.{ext}"),
                "format_id": f"html:{idx}",
                "extractor": "direct-http",
                "mode": "direct",
                "requires_ffmpeg": False,
                "item_index": idx,
                "_resolved_url": a_url,
            }
        )
    for idx, i_url in enumerate(parser.images[:6], start=1):
        ext = _infer_ext(i_url, "", "jpg")
        items.append(
            {
                "id": f"html-i-{idx}",
                "kind": "image",
                "title": title,
                "ext": ext,
                "quality": "Image",
                "size_bytes": None,
                "size_label": "Image",
                "filename": sanitize_filename(f"{title}-{idx}.{ext}"),
                "format_id": f"html:{idx}",
                "extractor": "direct-http",
                "mode": "direct",
                "requires_ffmpeg": False,
                "item_index": idx,
                "_resolved_url": i_url,
            }
        )

    return {
        "platform": platform,
        "title": title,
        "author": platform,
        "thumbnail_url": parser.images[0] if parser.images else None,
        "source_url": final_url,
        "extractor": "direct-http",
        "duration_seconds": None,
        "duration_label": None,
        "is_playlist_or_carousel": len([i for i in items if i["kind"] == "image"]) > 1,
        "ffmpeg_available": ffmpeg_status.ffmpeg_available,
        "items": items,
    }


async def inspect_media(url: str, settings: Settings, ffmpeg_status: FfmpegStatus) -> dict[str, Any]:
    safe_url = validate_public_url(url)
    assert_not_takedown_blocked(safe_url, settings.blocklist_file, settings.blocklist_domains)

    yt_result = await asyncio.to_thread(_inspect_with_yt_dlp, safe_url, settings, ffmpeg_status)
    if yt_result:
        return yt_result

    gdl_result = await asyncio.to_thread(_inspect_with_gallery_dl, safe_url, ffmpeg_status)
    if gdl_result:
        return gdl_result

    html_result = await _inspect_direct_or_html(safe_url, settings, ffmpeg_status)
    for item in html_result["items"]:
        item.pop("_resolved_url", None)

    if not html_result["items"]:
        raise ApiError(
            422,
            "NO_MEDIA_FOUND",
            "No publicly accessible video, audio, or image media was found at that URL.",
        )
    return html_result


def _pick_primary_file(
    workspace_dir: Path,
    preferred_exts: set[str] | None = None,
    *,
    strict: bool = False,
) -> Path | None:
    files = [
        p
        for p in workspace_dir.rglob("*")
        if p.is_file() and not p.name.endswith((".part", ".ytdl", ".temp"))
    ]
    if not files:
        return None
    if preferred_exts:
        matched = [p for p in files if p.suffix.lstrip(".").lower() in preferred_exts]
        if matched:
            return max(matched, key=lambda p: p.stat().st_size)
        if strict:
            return None
    return max(files, key=lambda p: p.stat().st_size)


def _convert_image_file(src_path: Path, target_fmt: str) -> Path:
    fmt_upper = target_fmt.strip().upper()
    if fmt_upper not in ("PNG", "JPG", "JPEG", "WEBP"):
        return src_path

    pil_fmt = "JPEG" if fmt_upper in ("JPG", "JPEG") else fmt_upper
    out_ext = "jpg" if pil_fmt == "JPEG" else pil_fmt.lower()
    out_path = src_path.with_suffix(f".{out_ext}")
    if out_path == src_path:
        return src_path

    with Image.open(src_path) as img:
        if pil_fmt == "JPEG" and img.mode in ("RGBA", "LA", "P"):
            bg = Image.new("RGB", img.size, (255, 255, 255))
            bg.paste(img.convert("RGBA"), mask=img.convert("RGBA").split()[-1])
            bg.save(out_path, format="JPEG", quality=92)
        else:
            img.save(out_path, format=pil_fmt)
    return out_path


def _video_format_selector(quality: str) -> str:
    q = (quality or "").lower()
    if "720" in q:
        return "bv*[height<=720][ext=mp4]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b"
    if "1080" in q:
        return "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b"
    if "2160" in q or "4k" in q:
        return "bv*[height<=2160][ext=mp4]+ba[ext=m4a]/b[height<=2160][ext=mp4]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b"
    return "bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b"


def _download_with_yt_dlp(
    url: str,
    category: str,
    requested_format: str,
    requested_quality: str,
    workspace_dir: Path,
    settings: Settings,
    ffmpeg_status: FfmpegStatus,
) -> DownloadResult | None:
    fmt_lower = (requested_format or "original").strip().lower()
    opts = _yt_dlp_base_opts(ffmpeg_status, settings)
    opts["outtmpl"] = str(workspace_dir / "%(title).70s.%(ext)s")

    def match_filter(info_dict: dict[str, Any], *, incomplete: bool = False) -> str | None:
        if info_dict.get("is_live") or info_dict.get("live_status") == "is_live":
            return "Live streams are not supported"
        dur = info_dict.get("duration")
        if isinstance(dur, (int, float)) and dur > settings.max_duration_seconds:
            return f"Media duration ({int(dur)}s) exceeds limit ({settings.max_duration_seconds}s)"
        return None

    opts["match_filter"] = match_filter

    if category == "audio":
        if not ffmpeg_status.ffmpeg_available:
            raise ApiError(
                503,
                "FFMPEG_MISSING",
                "FFmpeg is not available on the API host. Audio extraction (MP3/M4A) requires FFmpeg.",
            )
        target_codec = fmt_lower if fmt_lower in ("mp3", "m4a", "flac", "wav") else "mp3"
        bitrate = "320" if "320" in (requested_quality or "").lower() else "192"
        opts["format"] = "bestaudio/best"
        opts["postprocessors"] = [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": target_codec,
                "preferredquality": bitrate,
            }
        ]
    else:
        if not ffmpeg_status.ffmpeg_available:
            raise ApiError(
                503,
                "FFMPEG_MISSING",
                "FFmpeg is not available on the API host, so 1080p+ video and audio merging cannot run.",
            )
        target_container = fmt_lower if fmt_lower in ("mp4", "webm", "mkv") else "mp4"
        opts["format"] = _video_format_selector(requested_quality)
        opts["merge_output_format"] = target_container

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
    except yt_dlp.utils.DownloadError as exc:
        msg = str(exc)
        if "unsupported url" in msg.lower():
            return None
        if "exceeds limit" in msg.lower():
            raise ApiError(413, "MEDIA_TOO_LONG", msg) from exc
        if category in ("image", "more"):
            return None
        raise _map_extractor_error(msg) from exc

    if isinstance(info, dict) and "entries" in info and isinstance(info["entries"], list):
        info = next((e for e in info["entries"] if e), {})

    title = str((info or {}).get("title") or "Mediarulez Media").strip()
    preferred = AUDIO_EXTS if category == "audio" else VIDEO_EXTS
    downloaded_file = _pick_primary_file(
        workspace_dir,
        preferred_exts=preferred,
        strict=category in ("video", "audio"),
    )
    if not downloaded_file:
        return None

    size_bytes = downloaded_file.stat().st_size
    if size_bytes <= 0:
        raise ApiError(502, "EMPTY_DOWNLOAD", "Extracted file is empty.")
    if size_bytes > settings.max_file_size_bytes:
        raise ApiError(
            413,
            "FILE_TOO_LARGE",
            f"Downloaded file ({_format_bytes(size_bytes)}) exceeds {settings.max_file_size_mb} MB limit.",
        )

    ext = downloaded_file.suffix.lstrip(".").lower() or ("mp3" if category == "audio" else "mp4")
    clean_name = sanitize_filename(f"{title}.{ext}")
    return DownloadResult(
        file_path=downloaded_file,
        filename=clean_name,
        media_type=_guess_mime(ext, "audio/mpeg" if category == "audio" else "video/mp4"),
        ext=ext,
        size_bytes=size_bytes,
        extractor="yt-dlp",
        title=title,
    )


def _download_with_gallery_dl(
    url: str,
    requested_format: str,
    workspace_dir: Path,
    settings: Settings,
    item_index: int | None = None,
) -> DownloadResult | None:
    cmd = _resolve_gallery_dl_cmd()
    if not cmd:
        return None

    gdl_dir = workspace_dir / "gallery"
    gdl_dir.mkdir(parents=True, exist_ok=True)
    range_arg = str(item_index) if isinstance(item_index, int) and item_index > 0 else "1-15"
    proc = subprocess.run(
        [
            *cmd,
            "--dest",
            str(gdl_dir),
            "--range",
            range_arg,
            "--filesize-max",
            f"{settings.max_file_size_mb}M",
            "--",
            url,
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=60,
        shell=False,
    )

    files = [p for p in gdl_dir.rglob("*") if p.is_file() and p.stat().st_size > 0]
    if not files:
        if proc.returncode != 0:
            stderr_lower = (proc.stderr or "").lower()
            if any(k in stderr_lower for k in ("403", "private", "login", "unauthorized", "429")):
                raise _map_extractor_error(proc.stderr)
        return None

    total_size = sum(f.stat().st_size for f in files)
    if total_size > settings.max_file_size_bytes:
        raise ApiError(
            413,
            "FILE_TOO_LARGE",
            f"Gallery archive ({_format_bytes(total_size)}) exceeds {settings.max_file_size_mb} MB limit.",
        )

    if len(files) == 1:
        single = _convert_image_file(files[0], requested_format)
        ext = single.suffix.lstrip(".").lower() or "jpg"
        clean_name = sanitize_filename(f"{single.stem}.{ext}")
        return DownloadResult(
            file_path=single,
            filename=clean_name,
            media_type=_guess_mime(ext, "image/jpeg"),
            ext=ext,
            size_bytes=single.stat().st_size,
            extractor="gallery-dl",
            title=single.stem,
        )

    zip_path = workspace_dir / "mediarulez-gallery-images.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, img_file in enumerate(sorted(files), start=1):
            ext = img_file.suffix.lstrip(".").lower() or "jpg"
            arc_name = sanitize_filename(f"image-{idx:02d}-{img_file.stem}.{ext}")
            zf.write(img_file, arcname=arc_name)

    return DownloadResult(
        file_path=zip_path,
        filename="mediarulez-gallery-images.zip",
        media_type="application/zip",
        ext="zip",
        size_bytes=zip_path.stat().st_size,
        extractor="gallery-dl",
        title="Gallery Images",
    )


async def _download_direct_or_html_media(
    url: str,
    category: str,
    requested_format: str,
    workspace_dir: Path,
    settings: Settings,
    ffmpeg_status: FfmpegStatus,
    item_index: int | None = None,
) -> DownloadResult:
    html_info = await _inspect_direct_or_html(url, settings, ffmpeg_status)
    resp = await _ssrf_safe_fetch(url, method="GET", timeout=15.0)
    candidates: list[tuple[str, str, str]] = []
    title = html_info["title"]

    try:
        ct = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
        if ct.startswith(("video/", "audio/", "image/")):
            kind = "video" if ct.startswith("video/") else "audio" if ct.startswith("audio/") else "image"
            candidates.append((str(resp.url), kind, _infer_ext(str(resp.url), ct, "bin")))
        else:
            parser = _MediaHtmlParser(str(resp.url))
            parser.feed(resp.text[:512_000])
            for v in parser.videos:
                candidates.append((v, "video", _infer_ext(v, "", "mp4")))
            for a in parser.audios:
                candidates.append((a, "audio", _infer_ext(a, "", "mp3")))
            for i in parser.images:
                candidates.append((i, "image", _infer_ext(i, "", "jpg")))
    finally:
        await resp.aclose()

    filtered = [c for c in candidates if category == "more" or c[1] == category]
    if not filtered:
        raise ApiError(
            422,
            "NO_MEDIA_FOUND",
            f"No publicly downloadable {category} media was exposed at that link.",
        )

    idx = (item_index - 1) if isinstance(item_index, int) and 0 < item_index <= len(filtered) else 0
    target_url, target_kind, fallback_ext = filtered[idx]
    media_resp = await _ssrf_safe_fetch(target_url, method="GET", timeout=30.0)
    try:
        if media_resp.status_code >= 400:
            raise _map_extractor_error(f"HTTP Error {media_resp.status_code}")

        mime = (media_resp.headers.get("content-type") or "").split(";")[0].strip().lower()
        if mime.startswith("text/html"):
            raise ApiError(
                422,
                "HTML_INSTEAD_OF_MEDIA",
                "Source returned an HTML page instead of a binary media file.",
            )

        ext = _infer_ext(str(media_resp.url), mime, fallback_ext)
        out_path = workspace_dir / sanitize_filename(f"{title}.{ext}")

        written = 0
        with out_path.open("wb") as fh:
            async for chunk in media_resp.aiter_bytes(chunk_size=65536):
                written += len(chunk)
                if written > settings.max_file_size_bytes:
                    raise ApiError(
                        413,
                        "FILE_TOO_LARGE",
                        f"Media file exceeds the {settings.max_file_size_mb} MB limit.",
                    )
                fh.write(chunk)
    finally:
        await media_resp.aclose()

    if written <= 0:
        raise ApiError(502, "EMPTY_DOWNLOAD", "Source returned zero bytes.")

    if target_kind == "image":
        out_path = _convert_image_file(out_path, requested_format)
        ext = out_path.suffix.lstrip(".").lower() or ext

    final_name = sanitize_filename(f"{title}.{ext}")
    return DownloadResult(
        file_path=out_path,
        filename=final_name,
        media_type=mime if target_kind != "image" else _guess_mime(ext, mime or "image/jpeg"),
        ext=ext,
        size_bytes=out_path.stat().st_size,
        extractor="direct-http",
        title=title,
    )


async def download_media(
    *,
    url: str,
    category: str,
    requested_format: str,
    requested_quality: str,
    workspace_dir: Path,
    settings: Settings,
    ffmpeg_status: FfmpegStatus,
    item_index: int | None = None,
) -> DownloadResult:
    safe_url = validate_public_url(url)
    assert_not_takedown_blocked(safe_url, settings.blocklist_file, settings.blocklist_domains)
    cat = (category or "video").strip().lower()
    if cat not in ("video", "audio", "image", "more"):
        raise ApiError(400, "INVALID_CATEGORY", "Category must be one of: video, audio, image, more.")

    # Direct binary URL check first so direct CDN links don't hit yt-dlp unnecessarily
    if cat in ("image", "more"):
        gdl_res = await asyncio.to_thread(
            _download_with_gallery_dl,
            safe_url,
            requested_format,
            workspace_dir,
            settings,
            item_index,
        )
        if gdl_res and (cat == "image" or not any(ext in VIDEO_EXTS for ext in [gdl_res.ext])):
            return gdl_res

    if cat in ("video", "audio", "more"):
        yt_res = await asyncio.to_thread(
            _download_with_yt_dlp,
            safe_url,
            cat,
            requested_format,
            requested_quality,
            workspace_dir,
            settings,
            ffmpeg_status,
        )
        if yt_res:
            return yt_res

        # Auto-fallback to gallery-dl when user picked "more" and post has only images
        if cat == "more":
            gdl_fallback = await asyncio.to_thread(
                _download_with_gallery_dl,
                safe_url,
                requested_format,
                workspace_dir,
                settings,
                item_index,
            )
            if gdl_fallback:
                return gdl_fallback

    return await _download_direct_or_html_media(
        safe_url,
        cat,
        requested_format,
        workspace_dir,
        settings,
        ffmpeg_status,
        item_index=item_index,
    )
