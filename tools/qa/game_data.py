"""Check local QA releases. Network access requires the explicit --fetch flag."""

import argparse
import hashlib
from pathlib import Path
import subprocess
import time

# Upstream SHA-256 sources are linked in docs/spritejank-2.0/README.md.
RELEASES = {
    "freedoom": (
        "https://github.com/freedoom/freedoom/releases/download/v0.13.0/freedoom-0.13.0.zip",
        24143781,
        "3f9b264f3e3ce503b4fb7f6bdcb1f419d93c7b546f4df3e874dd878db9688f59",
    ),
    "flare": (
        "https://github.com/flareteam/flare-game/releases/download/v1.15/flare-mac-v1.15.dmg",
        613645376,
        "98bd0627d816fe525750537d7c8481932e9891aa17f7876bc0d29fcfc0bce6df",
    ),
}
DOWNLOADS = Path(__file__).resolve().parents[2] / ".local" / "downloads"


def report(message):
    print(time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), message, flush=True)


def check_release(name, fetch):
    url, expected, digest = RELEASES[name]
    dest = DOWNLOADS / url.rsplit("/", 1)[1]
    part = dest.with_suffix(dest.suffix + ".part")
    source = dest if dest.exists() else part
    if source.is_symlink():
        raise ValueError(f"Refusing symbolic link {source}")
    size = source.stat().st_size if source.exists() else 0
    if fetch and size < expected and source == part:
        DOWNLOADS.mkdir(parents=True, exist_ok=True)
        stalls = 0
        while size < expected and stalls < 6:
            report(f"{name} resuming at {size:,} of {expected:,} bytes")
            result = subprocess.run([
                "curl", "--disable", "--fail", "--silent", "--show-error",
                "--location", "--proto", "=https", "--proto-redir", "=https",
                "--connect-timeout", "20", "--speed-time", "90", "--speed-limit",
                "1024", "--continue-at", "-", "--output", str(part), url,
            ])
            current = part.stat().st_size if part.exists() else 0
            if current >= expected:
                break
            if result.returncode not in {0, 5, 6, 7, 16, 18, 28, 52, 55, 56, 92}:
                raise RuntimeError(f"curl error {result.returncode}, partial file preserved")
            stalls = stalls + 1 if current == size else 0
            size = current
            time.sleep(min(60, 2 ** stalls))
    size = source.stat().st_size if source.exists() else 0
    if size != expected:
        report(f"INCOMPLETE {name} {size:,} of {expected:,} bytes")
        return False
    with source.open("rb") as stream:
        actual = hashlib.file_digest(stream, "sha256").hexdigest()
    if actual != digest:
        report(f"FAILED {name} SHA-256 mismatch: {actual}")
        return False
    if fetch and source == part:
        if dest.exists():
            raise FileExistsError(dest)
        part.rename(dest)
    report(f"PASS {name} {size:,} bytes SHA-256 {actual}")
    return True


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("target", choices=["all", *RELEASES], default="all", nargs="?")
    parser.add_argument("--fetch", action="store_true", help="download and verify missing files")
    args = parser.parse_args()
    names = RELEASES if args.target == "all" else [args.target]
    results = [check_release(name, args.fetch) for name in names]
    raise SystemExit(0 if all(results) else 1)
