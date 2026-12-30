from __future__ import annotations

import ipaddress
import os
import re
import socket
from urllib.parse import quote, urlsplit

from .errors import ApiError

BLOCKED_HOSTNAMES = {
    "localhost",
    "localhost.localdomain",
    "ip6-localhost",
    "ip6-loopback",
    "metadata.google.internal",
    "metadata.goog",
    "instance-data",
    "metadata",
}

WINDOWS_RESERVED_NAMES = {
    "CON",
    "PRN",
    "AUX",
    "NUL",
    *(f"COM{i}" for i in range(1, 10)),
    *(f"LPT{i}" for i in range(1, 10)),
}

CGNAT_NETWORK = ipaddress.ip_network("100.64.0.0/10")


def is_ip_public(raw_ip: str) -> bool:
    """Return True only when IP is globally routable (never loopback/private/link-local/metadata)."""
    addr_text = raw_ip.split("%", 1)[0]
    try:
        ip = ipaddress.ip_address(addr_text)
    except ValueError:
        return False

    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped

    if (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    ):
        return False

    if isinstance(ip, ipaddress.IPv4Address) and ip in CGNAT_NETWORK:
        return False

    return ip.is_global


def validate_public_url(raw_url: str, resolve_dns: bool = True) -> str:
    """Validate URL scheme/host and resolve DNS to block SSRF into internal or metadata ranges."""
    if not isinstance(raw_url, str) or not raw_url.strip():
        raise ApiError(400, "INVALID_URL", "Please enter a valid media URL.")

    candidate = raw_url.strip()
    if len(candidate) > 2048:
        raise ApiError(400, "INVALID_URL", "URL exceeds the maximum allowed length (2048 characters).")

    if any(ord(ch) < 32 or ord(ch) == 127 for ch in candidate):
        raise ApiError(400, "INVALID_URL", "URL contains invalid control characters.")

    parsed = urlsplit(candidate)
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise ApiError(
            400,
            "INVALID_URL",
            "Only http:// and https:// URLs are supported.",
        )

    if parsed.username or parsed.password:
        raise ApiError(400, "INVALID_URL", "URLs containing embedded credentials are not permitted.")

    hostname = (parsed.hostname or "").strip().lower().rstrip(".")
    if not hostname:
        raise ApiError(400, "INVALID_URL", "Invalid URL: missing hostname.")

    if (
        hostname in BLOCKED_HOSTNAMES
        or hostname.endswith(".local")
        or hostname.endswith(".internal")
        or hostname.endswith(".localhost")
    ):
        raise ApiError(
            403,
            "SSRF_BLOCKED",
            "Local, internal, and cloud metadata endpoints are blocked for security.",
        )

    # Check literal IPs before DNS lookup
    try:
        ipaddress.ip_address(hostname)
        is_literal_ip = True
    except ValueError:
        is_literal_ip = False

    if is_literal_ip:
        if not is_ip_public(hostname):
            raise ApiError(
                403,
                "SSRF_BLOCKED",
                "Private, loopback, and link-local IP addresses are blocked for security.",
            )
        return candidate

    if not resolve_dns:
        return candidate

    port = parsed.port or (443 if scheme == "https" else 80)
    try:
        records = socket.getaddrinfo(hostname, port, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise ApiError(
            400,
            "UNRESOLVABLE_HOST",
            f"Could not resolve hostname '{hostname}'. Check the URL and try again.",
        ) from exc

    resolved_ips = [rec[4][0] for rec in records if rec and len(rec) >= 5 and rec[4]]
    if not resolved_ips:
        raise ApiError(400, "UNRESOLVABLE_HOST", f"Hostname '{hostname}' returned no network address.")

    for ip_str in resolved_ips:
        if not is_ip_public(ip_str):
            raise ApiError(
                403,
                "SSRF_BLOCKED",
                "Target resolves to a restricted internal or metadata network address.",
            )

    return candidate


def sanitize_filename(raw_name: str, fallback: str = "mediarulez-media", max_len: int = 80) -> str:
    """Create a filename safe on Windows, macOS, and Linux."""
    base, ext = os.path.splitext(raw_name.strip())
    cleaned_base = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", base)
    cleaned_base = re.sub(r"\s+", "-", cleaned_base)
    cleaned_base = re.sub(r"-{2,}", "-", cleaned_base).strip(" .-")

    if not cleaned_base or cleaned_base.upper() in WINDOWS_RESERVED_NAMES:
        cleaned_base = fallback

    cleaned_base = cleaned_base[:max_len].strip(" .-") or fallback
    cleaned_ext = re.sub(r"[^a-zA-Z0-9]", "", ext.lstrip(".")).lower()
    return f"{cleaned_base}.{cleaned_ext}" if cleaned_ext else cleaned_base


def ascii_header_filename(filename: str, fallback: str = "mediarulez-media") -> str:
    """Produce a pure-ASCII filename fallback for Content-Disposition."""
    sanitized = sanitize_filename(filename, fallback=fallback)
    base, ext = os.path.splitext(sanitized)
    ascii_base = base.encode("ascii", "ignore").decode("ascii")
    ascii_base = re.sub(r"[^a-zA-Z0-9._-]+", "-", ascii_base)
    ascii_base = re.sub(r"-{2,}", "-", ascii_base).strip(" .-") or fallback
    clean_ext = re.sub(r"[^a-zA-Z0-9]", "", ext.lstrip(".")).lower()
    return f"{ascii_base}.{clean_ext}" if clean_ext else ascii_base


def build_content_disposition(filename: str) -> str:
    safe_utf8 = sanitize_filename(filename)
    safe_ascii = ascii_header_filename(safe_utf8)
    encoded = quote(safe_utf8, safe="")
    return f"attachment; filename=\"{safe_ascii}\"; filename*=UTF-8''{encoded}"
