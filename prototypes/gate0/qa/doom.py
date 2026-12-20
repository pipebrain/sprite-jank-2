"""Independently decode the exported PWAD, then run MAP01 in Chocolate Doom."""

import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import shutil
from struct import unpack_from
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[3]
MAP = "MAP01 THINGS LINEDEFS SIDEDEFS VERTEXES SEGS SSECTORS NODES SECTORS REJECT BLOCKMAP".split()
IWAD_HASH = "a8772e088847032510d97ba2312406a6998f21cbab44d4ff10696faa9c0ecd4b"


def require(condition, detail):
    if not condition:
        raise ValueError(detail)


def directory(data, magic):
    kind, count, offset = unpack_from("<4sII", data)
    require(kind == magic and 12 <= offset <= len(data) - 16 * count, "Bad WAD header")
    for i in range(count):
        start, size, name = unpack_from("<II8s", data, offset + 16 * i)
        require(start + size <= len(data), "Lump outside WAD")
        if magic == b"PWAD" and size:
            require(12 <= start and start + size <= offset, "Lump outside payload")
        yield name.rstrip(b"\0").decode("ascii"), memoryview(data)[start:start + size]


def decode(patch):
    width, height, x, y = unpack_from("<HHhh", patch)
    require((width, height, x, y) == (80, 80, 40, 70), "Wrong canvas or offsets")
    colors, mask = bytearray(width * height), bytearray(width * height)
    cursor = 8 + 4 * width
    for col in range(width):
        require(unpack_from("<I", patch, 8 + 4 * col)[0] == cursor, "Bad column offset")
        end = 0
        while cursor < len(patch) and patch[cursor] != 255:
            top, size = unpack_from("BB", patch, cursor)
            require(top >= end and size and top + size <= height, "Overlapping or invalid posts")
            require(cursor + size + 4 <= len(patch), "Post overrun")
            end = top + size
            for dy in range(size):
                i = (top + dy) * width + col
                colors[i], mask[i] = patch[cursor + 3 + dy], 1
            cursor += size + 4
        require(cursor < len(patch), "Unterminated column")
        cursor += 1
    require(cursor == len(patch) and any(mask), "Unexpected patch extent")
    return sha256(colors).hexdigest(), sha256(mask).hexdigest()


def validate(root, iwad):
    manifest = json.loads((root / "manifest.json").read_text())
    report = json.loads((root / "doom/report.json").read_text())
    for key in ("assetId", "revision", "profileRevision"):
        require(report[key] == manifest[key], key)
    require(report["clipRevision"] == manifest["clip"]["revision"], "Wrong clip")
    data = iwad.read_bytes()
    require(sha256(data).hexdigest() == IWAD_HASH, "Expected Freedoom Phase 2 v0.13.0")
    palette = next(chunk for name, chunk in directory(data, b"IWAD") if name == "PLAYPAL")
    require(sha256(palette[:768]).hexdigest() == report["paletteSha256"], "Wrong palette")
    wad = (root / "doom/probe.wad").read_bytes()
    entries = list(directory(wad, b"PWAD"))
    expected = ["SKEL" + letter + str(rotation) for letter in "ABCDEF" for rotation in range(1, 9)]
    require([n for n, _ in entries] == [*MAP, "SS_START", *expected, "S_END"], "Wrong lump order")
    lumps = dict(entries)
    require(all(not lumps[n] for n in ("SS_START", "S_END", "MAP01")), "Nonempty marker")
    require(unpack_from("<10h", lumps["THINGS"]) == (-288, 0, 0, 1, 7, -80, 0, 180, 66, 7),
            "Expected player and SKEL test spawn on MAP01")
    level = [f for f in manifest["frames"] if f["projection"] == "level"]
    frames = {(f["sample"], f["direction"]): f for f in level}
    require(len(level) == len(frames) == 64, "Invalid level frame set")
    require(len(report["sprites"]) == report["authored"] == 48 and report["fallback"] == 0,
            "Walk frame accounting")
    unique = len({bytes(lumps[name]) for name in expected})
    for i, (name, record) in enumerate(zip(expected, report["sprites"], strict=True)):
        key = (round((i // 8) * 8 / 6), "S SW W NW N NE E SE".split()[i % 8])
        require(record["name"] == name and (record["sample"], record["direction"]) == key and
                record["sourceId"] == frames[key]["id"] and frames[key]["source"] == "authored", name)
        require(decode(lumps[name]) == (record["indicesSha256"], record["maskSha256"]),
                "Patch pixels or opacity differ in " + name)
    return {"asset": report["assetId"], "revision": report["revision"], "walkPatches": len(expected),
            "uniqueWalkPatches": unique,
            "lumps": len(lumps), "wadSha256": sha256(wad).hexdigest(), "iwadSha256": IWAD_HASH}


def run(root, iwad, engine):
    evidence = root / "doom-check"
    evidence.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="spritejank-doom-") as tmp:
        cwd = Path(tmp)
        shutil.copyfile(root / "doom/probe.wad", cwd / "probe.wad")
        (cwd / "default.cfg").write_text("screenblocks 11\n")
        (cwd / "extra.cfg").write_text("show_endoom 0\n")
        # Doom 1.9, medium skill, MAP01, one stationary player, 60 tics, end marker.
        header = bytes([109, 2, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0])
        (cwd / "smoke.lmp").write_bytes(header + bytes(60 * 4) + b"\x80")
        env = dict(os.environ, HOME=tmp, SDL_VIDEODRIVER="dummy", SDL_VIDEO_DRIVER="dummy",
                   SDL_AUDIODRIVER="dummy", SDL_RENDER_DRIVER="software", SDL_VIDEO_DUMMY_SAVE_FRAMES="1")
        command = [engine, "-iwad", str(iwad), "-merge", "probe.wad", "-config", "default.cfg",
                   "-extraconfig", "extra.cfg", "-savedir", str(cwd / "saves"), "-noautoload",
                   "-nosound", "-window", "-1", "-playdemo", "smoke"]
        result = subprocess.run(command, env=env, cwd=cwd, stdout=subprocess.PIPE,
                                stderr=subprocess.STDOUT, text=True, timeout=20)
        (evidence / "chocolate.log").write_text(result.stdout)
        for marker in ("Chocolate Doom 3.1.1", "Freedoom: Phase 2", "merging probe.wad",
                       "Playing demo smoke.lmp", "startmap: 1"):
            require(marker in result.stdout, "Missing runtime marker " + marker)
        result.check_returncode()
        # SDL3 dummy video can dump the presented framebuffer. Keep selected frames for review.
        images = sorted(cwd.glob("SDL_window*.bmp"))
        snapshots = []
        for i, path in enumerate(images[-56::4]):
            name = f"capture-{i:02d}"
            if shutil.which("sips"):
                out = evidence / (name + ".png")
                subprocess.run(["sips", "-s", "format", "png", path, "--out", out],
                               stdout=subprocess.DEVNULL, check=True)
            else:
                out = evidence / (name + ".bmp")
                shutil.copyfile(path, out)
            snapshots.append(out.name)
        return {"engine": "Chocolate Doom 3.1.1", "exit": result.returncode, "demoTics": 60,
                "presentedFramesCaptured": len(images), "review": snapshots}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT / ".local/qa/gate0")
    parser.add_argument("--iwad", type=Path, default=ROOT / ".local/games/freedoom-0.13.0/freedoom2.wad")
    parser.add_argument("--engine", default="chocolate-doom")
    parser.add_argument("--structure-only", action="store_true")
    args = parser.parse_args()
    summary = validate(args.root, args.iwad)
    if not args.structure_only:
        summary["runtime"] = run(args.root, args.iwad.resolve(), args.engine)
    print(json.dumps(summary, indent=2))
