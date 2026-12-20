"""Read the exported mod independently with Pillow. Print JSON and exit nonzero on any difference."""

import argparse
from hashlib import sha256
import json
from pathlib import Path

from PIL import Image


WORLD_ROWS = ("SW", "W", "NW", "N", "NE", "E", "SE", "S")
# Empyrean's isometric keyboard directions. A leftward walk uses row zero.
ROWS = ("W", "NW", "N", "NE", "E", "SE", "S", "SW")
# Counts and total durations from Fantasycore 1.15 animations/hero.txt.
STATES = {
    "stance": (4, 800), "run": (8, 533), "swing": (4, 400), "block": (2, 66),
    "hit": (2, 133), "die": (6, 800), "cast": (4, 400), "shoot": (4, 400),
}
SLOTS = {
    "cloth_shirt": "body", "dagger": "gear", "head_short": "empty", "buckler": "empty",
    "cloth_gloves": "empty", "cloth_pants": "empty", "cloth_sandals": "empty",
}


def check(passed, message):
    if not passed:
        raise ValueError(message)


def read_descriptor(path):
    """Keep repeated packed frame entries. Reject duplicate sections and scalar keys."""
    sections = {"": {}}
    current = sections[""]
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#"):
            continue
        if line.startswith("[") and line.endswith("]"):
            name = line[1:-1]
            check(name not in sections, f"duplicate {name} in {path}")
            current = sections[name] = {}
            continue
        key, value = line.split("=", 1)
        if key == "frame":
            current.setdefault("frame", []).append(value.split(","))
        else:
            check(key not in current, f"duplicate {key} in {path}")
            current[key] = value
    return sections


def check_descriptor(mod, graphic, sheet):
    sections = read_descriptor(mod / f"animations/avatar/male/{graphic}.txt")
    check(sections.pop("") == {
        "image": f"images/spritejank/{sheet}.png", "render_size": "128,128", "render_offset": "64,96"
    }, f"{graphic} sheet or pivot")
    check(list(sections) == list(STATES), f"{graphic} state order")
    for name, state in sections.items():
        count, duration = STATES[name]
        expected = {"frames": str(count), "duration": f"{duration}ms",
                    "type": {"stance": "back_forth", "run": "looped"}.get(name, "play_once")}
        if name == "die":
            # Resolve all six poses in all eight directions, including the explicit pivot.
            packed = state.pop("frame")
            check(len(packed) == 48, f"{graphic} death poses")
            coords = {(index, row): rect for index, row, *rect in packed}
            for i in range(count):
                for y, row in enumerate(WORLD_ROWS):
                    check(coords[str(i), row] == ["0", str(y*128), "128", "128", "64", "96"],
                          f"{graphic} death reference {i}/{row}")
        else:
            expected["position"] = "4" if name == "run" else "0"
        check(state == expected, f"{graphic} {name} differs from parent")


def read_sheet(mod, name):
    path = mod / f"images/spritejank/{name}.png"
    with Image.open(path) as image:
        check(image.format == "PNG" and image.size == (1536, 1024) and image.mode == "RGBA",
              f"incorrect PNG format or dimensions for {name}")
        image.verify()
    with Image.open(path) as image:
        return image.copy()


def frame(sheet, row, column):
    return sheet.crop((128*column, 128*row, 128*(column+1), 128*(row+1)))


def verify(root):
    folder = root / "flare"
    mod = folder / "mods/spritejank_smoke"
    manifest = json.loads((root / "manifest.json").read_text())
    report = json.loads((folder / "report.json").read_text())
    check(report["rows"] == list(ROWS) and report["worldRows"] == list(WORLD_ROWS), "isometric row mapping")
    check(manifest["version"] == 1 and manifest["clip"]["durationMs"] == 533 and
          manifest["clip"]["id"] == "walk", "wrong source clip or manifest version")
    check(all(manifest[k] == report[k] for k in ("assetId", "revision", "profileRevision")) and
          report["clipRevision"] == manifest["clip"]["revision"], "different asset, profile or clip")
    check(report["authored"] == 64 and report["fallback"] == 208 and report["strict"] is False,
          "incorrect coverage report")
    check(report["hero"] == "Brute" and report["appearance"] == 0 and
          report["equipment"] == [4, 5, 6, 7, 8, 11] and report["graphics"] == SLOTS, "wrong starting loadout")
    settings = read_descriptor(mod / "settings.txt")[""]
    check(settings["requires"] == "empyrean_campaign:1.15" and settings["game"] == "flare-game" and
          settings["engine_version_min"] == "1.15", "wrong campaign or engine")
    for graphic, layer in SLOTS.items():
        check_descriptor(mod, graphic, layer)
    empty = read_sheet(mod, "empty")
    check(empty.getchannel("A").getbbox() is None, "visible stock-slot placeholder")
    sheets = {layer: read_sheet(mod, layer) for layer in ("body", "gear")}
    raised = [f for f in manifest["frames"] if f["projection"] == "raised"]
    frames = {(f["direction"], f["sample"]): f for f in raised}
    check(len(frames) == len(raised) == 64 and len({f["id"] for f in raised}) == 64, "invalid frame set")
    overlap = 0
    visible = 0
    for row, direction in enumerate(ROWS):
        for layer, image in sheets.items():
            hold = frame(image, row, 4).tobytes()
            for column in range(4):
                check(frame(image, row, column).tobytes() == hold, f"{layer} hold {direction}/{column}")
        for sample in range(8):
            expected = frames[direction, sample]
            check(expected["pivot"] == [64, 96] and expected["width"] == expected["height"] == 128 and
                  expected["crop"] == [0, 0, 128, 128] and expected["source"] == "authored" and
                  expected["yawDeg"] == (row+2)*45 % 360 and
                  expected["pitchDeg"] == 35 and abs(expected["timeMs"] - sample*533/8) <= 1,
                  f"invalid placement or timing {direction}/{sample}")
            layers = {k: frame(v, row, 4+sample) for k, v in sheets.items()}
            # The starting main hand is above the chest in rows 3, 4 and 5.
            order = ["body", "gear"] if row in (3, 4, 5) else ["gear", "body"]
            check(expected["order"] == order, f"wrong hand depth {direction}")
            layers["flat"] = Image.alpha_composite(layers[order[0]], layers[order[1]])
            overlap += sum(a != 0 and b != 0 for a, b in zip(
                layers["body"].getchannel("A").tobytes(), layers["gear"].getchannel("A").tobytes()))
            visible += int(layers["flat"].tobytes() != layers["body"].tobytes())
            for layer, image in layers.items():
                check(image.getbbox() is not None, f"empty {layer} {direction}/{sample}")
                check(sha256(image.tobytes()).hexdigest() == expected["passes"][layer]["sha256"],
                      f"pixel mismatch {layer} {direction}/{sample}")
    check(overlap == report["overlapPixels"] and visible > 0, "incorrect overlap count or invisible gear")
    return {"revision": manifest["revision"], "descriptors": len(SLOTS), "layers": 2,
            "runPoses": len(raised), "compositeMatches": 64, "overlapPixels": overlap,
            "posesWithVisibleGear": visible, "heldPoses": sum(n*8 for k, (n, _) in STATES.items() if k != "run"),
            "check": "PNG and descriptor readback"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, nargs="?", default=Path(__file__).resolve().parents[3] / ".local/qa/gate0")
    print(json.dumps(verify(parser.parse_args().root), indent=2))
