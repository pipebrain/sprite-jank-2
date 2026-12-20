"""Build offline from a recorded native reference. --froxel independently recaptures it."""

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

from reference import fixtures, sweep

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
TARGET = "wasm32-unknown-unknown"
GOLDEN = HERE / "evidence/reference.json"


def run(*args, cwd=HERE, **kwargs):
    return subprocess.run(args, cwd=cwd, check=True, **kwargs)


def notices(packages):
    sections = [(ROOT / "LICENSE").read_text(), "Froxel 0.8.0 • dfefdb6490011fe324f4585aac5e7e176ee4b982",
                "https://github.com/theromis/Froxel", (HERE / "LICENSE-FROXEL").read_text()]
    for package in packages:
        if package["source"] is None:
            continue
        folder = Path(package["manifest_path"]).parent
        sections.append(f'{package["name"]} {package["version"]} • {package["license"]}')
        if "MIT" not in package["license"]:
            raise RuntimeError(f"Review notice requirements for {folder.name}")
        sections.append((folder / "LICENSE-MIT").read_text())
        if "Unicode-3.0" in package["license"]:
            sections.append((folder / "LICENSE-UNICODE").read_text())
    return "\n\n".join(sections)


def verify_host(host, cases):
    inputs = "".join(json.dumps(c["input"]) + "\n" for c in cases)
    reply = run(host, input=inputs, stdout=subprocess.PIPE, text=True).stdout.splitlines()
    for case, line in zip(cases, reply, strict=True):
        if json.loads(line) != case["expected"]:
            raise ValueError(f'Rust result differs from native Froxel for {case["name"]}')
    print(f"Host matches {len(cases)} native results.", flush=True)


def portable_page(vite, web, folder):
    """Inline Vite's one module and stylesheet so the lab also runs over file://."""
    run(vite, "build", "--mode", "portable", "--base", "./", "--outDir", folder,
        "--emptyOutDir", cwd=web)
    page = (folder / "index.html").read_text()
    for ext, tag, pattern in (
        ("css", "style", r'<link [^>]*href="\./assets/[^"]+\.css"[^>]*>'),
        ("js", 'script type="module"', r'<script [^>]*src="\./assets/[^"]+\.js"[^>]*></script>'),
    ):
        asset, = (folder / "assets").glob("*." + ext)
        body = asset.read_text()
        closing = "</" + tag.split()[0] + ">"
        if closing in body.lower():
            raise ValueError(f"Cannot safely embed {asset.name}")
        page, count = re.subn(pattern, lambda _: f"<{tag}>{body}{closing}", page)
        if count != 1:
            raise ValueError(f"Expected a single linked {ext} asset")
    (HERE / "dist/SpriteJank-Lab.html").write_text(page)


def reference_cases(stage, args, path, generate, *flags):
    if args.froxel:
        recapture = stage / path.name
        run(sys.executable, "-B", HERE / "reference.py", "--froxel", args.froxel,
            "--output", recapture, *flags)
        if path.exists() and json.loads(path.read_text()) != json.loads(recapture.read_text()):
            raise ValueError(f"{path.name} changed. Inspect separately before updating evidence.")
        if not path.exists():
            shutil.copyfile(recapture, path)
    cases = json.loads(path.read_text())
    if [(c["name"], c["input"]) for c in cases] != list(generate()):
        raise ValueError("Inputs changed. Recapture and review native results.")
    return cases


def build(stage, args):
    cases = reference_cases(stage, args, GOLDEN, fixtures)
    cases += reference_cases(stage, args, HERE / "evidence/sweep.json", sweep, "--sweep")

    cargo = ["--locked", "--offline"]
    metadata = json.loads(run("cargo", "metadata", *cargo, "--format-version=1",
                              stdout=subprocess.PIPE).stdout)
    target = Path(metadata["target_directory"])
    bindgen = os.environ.get("WASM_BINDGEN", "wasm-bindgen")
    version = next(p["version"] for p in metadata["packages"] if p["name"] == "wasm-bindgen")
    if run(bindgen, "--version", stdout=subprocess.PIPE, text=True).stdout.strip() != "wasm-bindgen " + version:
        raise RuntimeError("Use wasm-bindgen CLI " + version)
    run("cargo", "test", *cargo)
    run("cargo", "build", *cargo, "--bin", "spritejank-carve")
    verify_host(target / "debug" / "spritejank-carve", cases)
    run("cargo", "build", *cargo, "--lib", "--target", TARGET, "--release")

    # Stage on a native filesystem. Only the built, static files go to dist/.
    web = stage / "web"
    shutil.copytree(HERE / "web", web, ignore=shutil.ignore_patterns("._*", ".DS_Store"))
    public = web / "public"
    public.mkdir()
    shutil.copyfile(GOLDEN, public / "reference.json")
    (public / "NOTICES.txt").write_text(notices(metadata["packages"]))
    run(bindgen, "--target", "web", "--no-typescript", "--out-dir", web / "pkg",
        "--out-name", "carve", target / TARGET / "release/spritejank_carve.wasm")
    vite = os.environ.get("VITE_BIN", ROOT / "web/node_modules/.bin/vite")
    run(vite, "build", "--base", "./", "--outDir", HERE / "dist", "--emptyOutDir", cwd=web)
    portable_page(vite, web, stage / "portable")
    print(f"Static lab: {HERE / 'dist'}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--froxel", type=Path, help="Pinned native Froxel 0.8.0 executable")
    args = parser.parse_args()
    if args.froxel:
        args.froxel = args.froxel.resolve(strict=True)
    with tempfile.TemporaryDirectory(prefix="spritejank-vite-") as work:
        build(Path(work), args)
