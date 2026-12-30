from __future__ import annotations

import argparse
import importlib.metadata
import json
import shutil
import subprocess
import sys


def get_installed_versions() -> dict[str, str]:
    versions: dict[str, str] = {}
    for pkg in ("yt-dlp", "gallery-dl"):
        try:
            versions[pkg] = importlib.metadata.version(pkg)
        except importlib.metadata.PackageNotFoundError:
            versions[pkg] = "not-installed"
    return versions


def upgrade_extractors(*, check_only: bool = False) -> dict[str, object]:
    """Safely upgrade yt-dlp[default] and gallery-dl using explicit argument arrays (never shell=True)."""
    before = get_installed_versions()
    if check_only:
        return {"mode": "check-only", "versions": before}

    uv_bin = shutil.which("uv")
    packages = ["yt-dlp[default]", "gallery-dl"]

    if uv_bin:
        cmd = [uv_bin, "pip", "install", "--python", sys.executable, "-U", *packages]
    else:
        cmd = [sys.executable, "-m", "pip", "install", "--no-cache-dir", "-U", *packages]

    proc = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        shell=False,
        timeout=180,
    )
    after = get_installed_versions()
    return {
        "mode": "upgrade",
        "exit_code": proc.returncode,
        "before": before,
        "after": after,
        "output": (proc.stdout or proc.stderr)[-800:],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Mediarulez extractor updater (yt-dlp & gallery-dl)")
    parser.add_argument("--check", action="store_true", help="Inspect current extractor versions without installing")
    args = parser.parse_args()
    result = upgrade_extractors(check_only=args.check)
    print(json.dumps(result, indent=2))
    if result.get("exit_code", 0) != 0:
        sys.exit(int(result["exit_code"]))


if __name__ == "__main__":
    main()
