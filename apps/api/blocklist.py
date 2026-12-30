from __future__ import annotations

import json
import re
from pathlib import Path
from urllib.parse import urlsplit

from .errors import ApiError


def load_blocklist(blocklist_file: Path, extra_domains: list[str] | None = None) -> tuple[set[str], list[re.Pattern[str]]]:
    domains: set[str] = {d.strip().lower().lstrip(".") for d in (extra_domains or []) if d.strip()}
    patterns: list[re.Pattern[str]] = []

    if blocklist_file.is_file():
        try:
            payload = json.loads(blocklist_file.read_text(encoding="utf-8"))
            for domain in payload.get("blocked_domains", []):
                if isinstance(domain, str) and domain.strip():
                    domains.add(domain.strip().lower().lstrip("."))
            for raw_pattern in payload.get("blocked_url_patterns", []):
                if isinstance(raw_pattern, str) and raw_pattern.strip():
                    patterns.append(re.compile(raw_pattern.strip(), re.IGNORECASE))
        except Exception:
            # Keep env domains active even if blocklist file cannot be parsed
            pass

    return domains, patterns


def assert_not_takedown_blocked(url: str, blocklist_file: Path, extra_domains: list[str] | None = None) -> None:
    """Reject domains or URLs subject to DMCA/policy takedown notices (HTTP 451)."""
    domains, patterns = load_blocklist(blocklist_file, extra_domains)
    parsed = urlsplit(url)
    host = (parsed.hostname or "").strip().lower().rstrip(".")

    for blocked in domains:
        if host == blocked or host.endswith(f".{blocked}"):
            raise ApiError(
                451,
                "TAKEDOWN_BLOCKED",
                "Downloads from this domain have been disabled due to a rights-holder takedown or policy request.",
            )

    for pattern in patterns:
        if pattern.search(url):
            raise ApiError(
                451,
                "TAKEDOWN_BLOCKED",
                "This URL is disabled due to a rights-holder takedown or policy request.",
            )
