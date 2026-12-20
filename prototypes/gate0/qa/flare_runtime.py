"""Run the local FLARE 1.15 Mac release against disposable copies of a Brute save."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time
from zipfile import ZipFile

from PIL import Image

import flare

LAB = Path(__file__).resolve().parents[1]
LOCAL = LAB.parents[1] / ".local"
OUT = LOCAL / "qa/gate0"
CHECK = OUT / "flare-check"
WHEEL = LOCAL / "downloads/pysdl2_dll-2.32.10-py2.py3-none-macosx_10_11_x86_64.whl"
SDL_HASH = "cab126a82c2bd2cd79b6cb8da906916884789c9f4f1ae4cf861f26438ce651a4"
ENGINE_HASH = "c77e9f459c87cf18d9a265f1ee563229e19a801c04ea020d0c8dbd0b6cb270f2"
MOD = "mods/spritejank_smoke/"
SETTINGS = """fullscreen=0
resolution_w=1706
resolution_h=960
texture_filter=0
max_fps=60
language=en
mouse_move=0
setup_mousemove=1
setup_language=1
pause_on_focus_loss=0
"""
# Arrival at 1:1 resolution. The ground anchor is (854,481) after FLARE's pixel rounding.
RECT = (790, 385, 918, 513)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def support(directory):
    """Supply only the four SDL frameworks to the child, without installing the wheel."""
    flare.check(digest(WHEEL) == SDL_HASH, "Wrong SDL wheel")
    with ZipFile(WHEEL) as wheel:
        for name in ("SDL2", "SDL2_image", "SDL2_mixer", "SDL2_ttf"):
            folder = name + ".framework"
            for entry in wheel.namelist():
                if entry.startswith("sdl2dll/dll/" + folder + "/") and not entry.endswith("/"):
                    target = directory / entry.removeprefix("sdl2dll/dll/")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(wheel.read(entry))
            (directory / f"lib{name}-2.0.0.dylib").symlink_to(directory / folder / "Versions/A" / name)


def setup(cwd, state, package):
    config = cwd / "config/flare"
    config.mkdir(parents=True)
    (config / "settings.txt").write_text(SETTINGS)
    mods = "fantasycore\nempyrean_campaign\n"
    if state != "stock":
        mods += "spritejank_smoke\n"
        for name, data in package.items():
            target = cwd / "data/flare" / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
    (config / "mods.txt").write_text(mods)
    saves = cwd / "data/flare/saves/empyrean"
    with ZipFile(CHECK / "arrival.zip") as fixture:
        expected = {"1/avatar.txt", "1/stash_HC.txt", "1/fow/609772213918194884.txt",
                    "stash.txt", "extended_items.txt"}
        flare.check(set(fixture.namelist()) == expected and len(fixture.infolist()) == len(expected)
                    and sum(i.file_size for i in fixture.infolist()) < 65536, "Unexpected Arrival save")
        fixture.extractall(saves)
    avatar = saves / "1/avatar.txt"
    text = avatar.read_text()
    for marker in ("class=Brute,Exiled", "option=male,head_short,", "active_equipment_set=1",
                   "spawn=maps/arrival.txt,20,20", "equipped=7,0,0,0,8,11,0,4,5,6,",
                   "equipped_quantity=1,0,0,0,1,1,0,1,1,1,"):
        flare.check(marker in text, "Expected the Gate 0 save with " + marker)
    if state == "empty":
        # Keep item 11 (buckler) and every other slot. Clear item 8 and its quantity.
        avatar.write_text(text.replace("equipped=7,0,0,0,8,", "equipped=7,0,0,0,0,")
                          .replace("equipped_quantity=1,0,0,0,1,", "equipped_quantity=1,0,0,0,0,"))


def capture(resources, libraries, state, package):
    with tempfile.TemporaryDirectory(prefix="courier-") as temp:
        cwd = Path(temp).resolve()
        setup(cwd, state, package)
        env = dict(os.environ, HOME=str(cwd), XDG_CONFIG_HOME=str(cwd/"config"), XDG_DATA_HOME=str(cwd/"data"),
                   XDG_CACHE_HOME=str(cwd/"cache"), XDG_DATA_DIRS=str(resources),
                   DYLD_LIBRARY_PATH=f"{libraries}:{resources}/lib", DYLD_FRAMEWORK_PATH=str(libraries),
                   SDL_VIDEODRIVER="dummy", SDL_AUDIODRIVER="dummy", SDL_RENDER_DRIVER="software",
                   SDL_VIDEO_DUMMY_SAVE_FRAMES="1")
        log = CHECK / f"{state}.log"
        command = [resources/"flare", f"--data-path={resources}/", "--renderer=sdl", "--no-audio", "--load-slot=1"]
        with log.open("w") as stream:
            proc = subprocess.Popen(command, cwd=cwd, env=env, stdout=stream, stderr=subprocess.STDOUT)
            try:
                deadline = time.monotonic() + 15
                while time.monotonic() < deadline and proc.poll() is None:
                    if len(list(cwd.glob("SDL_window*.bmp"))) >= 42:
                        break
                    time.sleep(0.04)
            finally:
                if proc.poll() is None:
                    proc.terminate()
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
        trace = log.read_text()
        mods = "Active mods: default, fantasycore (1.15), empyrean_campaign (1.15)"
        if state != "stock":
            mods += ", spritejank_smoke (1.0)"
        for marker in (mods + "\n", "Loading map 'maps/arrival.txt'", "Internal render size is 1706x960",
                       str(cwd/"data/flare"), str(cwd/"config/flare"), "Cleaning up: RenderDevice"):
            flare.check(marker in trace, f"{log} missing {marker}")
        frames = sorted(cwd.glob("SDL_window*.bmp"))
        flare.check(proc.returncode == 0 and len(frames) >= 40, f"Capture failed, see {log}")
        path = CHECK / f"{state}.png"
        subprocess.run(["sips", "-s", "format", "png", frames[39], "--out", path],
                       check=True, stdout=subprocess.DEVNULL)
        errors = [line.split("ERROR: ", 1)[1] for line in trace.splitlines() if "ERROR: " in line]
        with Image.open(frames[39]) as image:
            flare.check(image.size == (1706, 960), "Unexpected framebuffer size")
            return image.crop(RECT), errors


def verify(resources):
    flare.check(digest(resources/"flare") == ENGINE_HASH, "Expected the FLARE 1.15 Mac release")
    browser = json.loads((LAB/"evidence/browser.json").read_text())
    download = OUT / "Beacon-Courier.zip"
    flare.check(digest(download) == browser["archiveSha256"], "Stale browser download")
    readback = json.loads((LAB/"evidence/readback.json").read_text())
    flare.check(readback["archiveSha256"] == browser["archiveSha256"], "Run qa/verify.py for this ZIP first")
    flare.verify(OUT)
    with ZipFile(download) as archive:
        package = {}
        for key in archive.namelist():
            if key.startswith("flare/" + MOD):
                target = (OUT/key).resolve()
                flare.check(target.is_relative_to((OUT/"flare"/MOD).resolve()), "Invalid overlay path")
                data = archive.read(key)
                flare.check(target.read_bytes() == data, "Unpacked overlay differs from ZIP")
                package[key.removeprefix("flare/")] = data
        flare.check(len(package) == 11, "Wrong overlay file count")
    frames = {}
    with tempfile.TemporaryDirectory(prefix="courier-sdl-") as folder:
        libraries = Path(folder).resolve()
        support(libraries)
        for state in ("stock", "equipped", "empty", "restored"):
            frames[state], errors = capture(resources, libraries, state, package)
            if state == "stock":
                flare.check(all("images/menus/game_over.png" in e for e in errors), str(errors))
                baseline = errors
            flare.check(errors == baseline, f"New runtime errors in {state}: {errors}")
    # Default facing in Arrival is screen south, world SE. Compare raw RGB at every
    # opaque source pixel. Changes anywhere else in the 128×128 tile are failures.
    def pose(layer):
        return flare.frame(flare.read_sheet(OUT/"flare"/MOD, layer), 6, 0)

    body, gear = pose("body"), pose("gear")
    on, off = frames["equipped"], frames["empty"]
    flare.check(frames["stock"].tobytes() != on.tobytes(), "No visible override")
    flare.check(frames["restored"].tobytes() == on.tobytes(), "Restored tile differs")
    counts = {"body": 0, "gear": 0}
    for y in range(128):
        for x in range(128):
            p = (x, y)
            b, g = body.getpixel(p), gear.getpixel(p)
            before, after = on.getpixel(p), off.getpixel(p)
            if b[3]:
                flare.check(before == after == b[:3], f"Body mismatch {p}")
                counts["body"] += 1
            if g[3] and not b[3]:
                flare.check(before == g[:3] and before != after, f"Beacon mismatch {p}")
                counts["gear"] += 1
            else:
                flare.check(before == after, f"Unexpected change at {p}")
    flare.check(all(counts.values()), "Missing body or gear")
    return {"engine": "FLARE 1.15 macOS x86_64", "engineSha256": ENGINE_HASH, "sdlWheelSha256": SDL_HASH,
            "archiveSha256": browser["archiveSha256"], "revision": browser["revision"],
            "fixtureSha256": digest(CHECK/"arrival.zip"), "campaign": "Empyrean 1.15", "map": "Arrival",
            "hero": "Brute, male, head_short", "overlayFiles": len(package), "control": "stock",
            "captures": list(frames), "resolution": [1706, 960], "presentedFrame": 40,
            "screenFacing": "S", "worldFacing": "SE", "actorRectXYXY": RECT, "removedItem": 8,
            "matchingBodyPixels": counts["body"], "changedGearPixels": counts["gear"],
            "otherChangesInsideTile": 0, "restoredTileExact": True, "stockErrors": baseline, "newErrors": []}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("resources", type=Path, help="Flare.app/Contents/Resources")
    report = verify(parser.parse_args().resources.resolve())
    result = json.dumps(report, indent=2) + "\n"
    (LAB/"evidence/flare-runtime.json").write_text(result)
    print(result, end="")
