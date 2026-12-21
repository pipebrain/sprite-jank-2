"""Build the static and offline Kestrel or Workspace editor from the verified Froxel spike."""
import argparse
import base64
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SPIKE = HERE.parent / "froxel-wasm"
WORKSPACE = HERE.parent / "workspace"
MODULES = Path(os.environ.get("WEB_MODULES", ROOT / "web/node_modules")).resolve()
# The spike records the WASM digest and the worker filename. Pin the worker bytes too.
WORKER_HASH = "7196be83286a81b751c5fe8735d82b0a33a9c90bb8bf2b0cf366c67e29d7aa70"


def runtime():
    evidence = json.loads((SPIKE / "evidence/browser.json").read_text())
    assets = SPIKE / "dist"
    worker, = (assets / p for p in evidence["requests"] if p.startswith("assets/worker-"))
    wasm, = (assets / p for p in evidence["requests"] if p.endswith(".wasm"))
    for path, digest in ((worker, WORKER_HASH), (wasm, evidence["wasmSha256"])):
        if not path.is_file() or sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Missing or changed {path.name}. Rebuild and verify the Froxel spike.")
    return worker, wasm


def notices(workspace=False):
    editor = "Workspace" if workspace else "Kestrel"
    parts = [f"SpriteJank • {editor}", (SPIKE / "dist/NOTICES.txt").read_text()]
    locked = json.loads((ROOT / "web/package-lock.json").read_text())["packages"]
    for name in ("react", "react-dom", "scheduler", "lucide-react", "vite"):
        package = MODULES / name
        version = json.loads((package / "package.json").read_text())["version"]
        if version != locked["node_modules/" + name]["version"]:
            raise ValueError("Version mismatch for " + name)
        if name != "vite":
            parts.extend([f"{name} {version}", (package / "LICENSE").read_text()])
    if workspace:
        # Neither npm package ships a LICENSE. Both share one upstream commit.
        for name in ("dockview", "dockview-core"):
            version = json.loads((MODULES / name / "package.json").read_text())["version"]
            if version != locked["node_modules/" + name]["version"] or version != "4.13.1":
                raise ValueError(f"Check the workspace license notice and lockfile for {name} {version}")
        parts.append((WORKSPACE / "notices/Dockview.txt").read_text())
        parts.extend(["PLAYPAL bank 0 • Freedoom Phase 2 (0.13.0) • Colin Phipps",
                      (HERE.parent / "gate0/notices/Freedoom.txt").read_text()])
    return "\n\n".join(parts)


def write_fixtures(folder, data):
    folder.mkdir()
    for side, url in zip(("front", "left", "top"), data["references"], strict=True):
        image = base64.b64decode(url.removeprefix("data:image/png;base64,"), validate=True)
        if not image.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("Invalid reference PNG for " + side)
        (folder / f"{side}.png").write_bytes(image)
    cells = base64.b64decode(data["truth"], validate=True)
    if not cells or len(cells) % 4:
        raise ValueError("Expected a non-empty stream of XYZ and slot bytes")
    truth = [list(cells[i:i+4]) for i in range(0, len(cells), 4)]
    (folder / "truth.json").write_text(json.dumps(truth, separators=(",", ":")) + "\n")


def inline_page(folder):
    html = (folder / "index.html").read_text()
    for ext, tag, pattern in (
        ("css", "style", r'<link [^>]*href="\./assets/[^"]+\.css"[^>]*>'),
        ("js", 'script type="module"', r'<script [^>]*src="\./assets/[^"]+\.js"[^>]*></script>'),
    ):
        asset, = (folder / "assets").glob("*." + ext)
        body = asset.read_text()
        closing = "</" + tag.split()[0]
        if closing in body.lower():
            raise ValueError("Unsafe HTML terminator in " + asset.name)
        html, count = re.subn(pattern, lambda _: f"<{tag}>{body}{closing}>", html)
        if count != 1:
            raise ValueError("Expected one linked " + ext + " file")
    return html


def build(stage, workspace=False):
    # Keep Vite, generated modules, and dependency links on a native filesystem.
    for path in HERE.iterdir():
        if path.name.startswith(".") or not path.is_file():
            continue
        if path.suffix in (".js", ".mjs", ".jsx", ".css") or path.name in ("index.html", "package.json"):
            shutil.copyfile(path, stage / path.name)
    if workspace:
        for path in WORKSPACE.iterdir():
            if not path.name.startswith(".") and path.is_file() and path.suffix in (".js", ".jsx", ".css"):
                shutil.copyfile(path, stage / path.name)
        index = stage / "index.html"
        html = index.read_text()
        for original, replacement in (('src="./kestrel.jsx"', 'src="./workspace.jsx"'),
                                      ("Kestrel · SpriteJank", "SpriteJank · Workspace")):
            if html.count(original) != 1:
                raise ValueError("Expected one occurrence in Gate 1 index.html of " + original)
            html = html.replace(original, replacement)
        index.write_text(html)
    (stage / "node_modules").symlink_to(MODULES, target_is_directory=True)
    # Workspace sources retain the same relative imports in Node tests and
    # both Vite builds, even though the build flattens the editor directories.
    aliases = {
        "../../web/src/engine/browser-wad.js": str(ROOT / "web/src/engine/browser-wad.js"),
        "../gate0/adapters/png.js": str(HERE.parent / "gate0/adapters/png.js"),
        "../gate1/model.js": str(stage / "model.js"),
    } if workspace else {}
    (stage / "vite.config.mjs").write_text("const alias = " + json.dumps(aliases) + """; export default {
      resolve: { alias },
      esbuild: { jsx: 'automatic' },
      build: { target: 'es2022', modulePreload: false, assetsInlineLimit: () => true,
               chunkSizeWarningLimit: 1024 }
    }""")
    worker, wasm = runtime()
    subprocess.run(["node", "generate.mjs"], cwd=stage, check=True)
    data = json.loads((stage / "fixture-data.json").read_text())
    data["notices"] = notices(workspace)
    shared = "".join(f"export const {key} = {json.dumps(data[key])};\n"
                     for key in ("references", "truth", "palette", "names", "notices"))
    if workspace:
        # The checked-in bank matches the audited Freedoom Phase 2 lump.
        pins = json.loads((ROOT / "docs/spritejank-2.0/planning/provenance.json").read_text())
        bank = (ROOT / "src/sprite_gen/data/playpal.lmp").read_bytes()
        if len(bank) != 768 or sha256(bank).hexdigest() != pins["phase2Palette"]["sha256"]:
            raise ValueError("Unexpected PLAYPAL bank")
        shared += f"export const playpal = new Uint8Array({list(bank)});\n"

    def bundle(folder, source):
        (stage / "generated.js").write_text(shared + source)
        # Native loading keeps Vite from writing temporary config into shared node_modules.
        subprocess.run([MODULES / ".bin/vite", "build", "--configLoader", "native",
                        "--base", "./", "--outDir", folder.name],
                       cwd=stage, check=True)

    output = stage / "dist"
    bundle(output, f'export function createWorker() {{ return new Worker("./assets/{worker.name}", '
                   '{type: "module"}); }\n')
    for path in (worker, wasm):
        shutil.copyfile(path, output / "assets" / path.name)
    (output / "NOTICES.txt").write_text(data["notices"])
    write_fixtures(output / "fixtures", data)

    # file:// has an opaque origin. Use a classic blob worker with the same
    # binary in a data URL and the worker's own location as the URL base.
    script = worker.read_text()
    if script.count(wasm.name) != 1:
        raise ValueError("Expected one relative WASM reference in worker")
    url = "data:application/wasm;base64," + base64.b64encode(wasm.read_bytes()).decode("ascii")
    script = script.replace(wasm.name, url).replace("import.meta.url", "self.location.href")
    portable = stage / "portable"
    bundle(portable, f'const url = URL.createObjectURL(new Blob([{json.dumps(script)}], '
                     '{type: "text/javascript"}));\n'
                     'export function createWorker() { return new Worker(url); }\n')
    (output / ("Workspace.html" if workspace else "Kestrel.html")).write_text(inline_page(portable))
    shutil.copytree(output, (WORKSPACE if workspace else HERE) / "dist", dirs_exist_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", action="store_true", help="Build the tiled editor in ../workspace/dist")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="spritejank-gate1-") as temp:
        build(Path(temp), workspace=args.workspace)
