"""Generate original mask cases and optionally capture pinned Froxel MCP replies."""

import argparse
from copy import deepcopy
import json
from pathlib import Path
from random import Random
import subprocess


STAIR = Path(__file__).resolve().parents[2] / "tools/qa/fixtures/stair.json"
PROTOCOL = "2025-06-18"


def figure():
    """A 40-cell survey robot. Only its three raster projections go to Froxel."""
    width, depth, height = 24, 12, 40
    legend = {"A": 7, "N": 11, "W": 17, "R": 253, "E": 255}
    model = {}

    def box(ink, x0, x1, y0, y1, z0, z1):
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                for z in range(z0, z1 + 1):
                    model[x, y, z] = ink

    for x in (6, 13):
        box("N", x, x + 4, 4, 8, 2, 15)   # legs and knee hinges
        box("A", x, x + 4, 3, 9, 4, 9)
        box("W", x, x + 4, 2, 3, 8, 9)
        box("N", x - 1, x + 5, 0, 9, 0, 3)
        box("W", x - 1, x + 5, 0, 1, 1, 2)

    box("N", 6, 17, 3, 9, 14, 18)         # waist and torso
    box("A", 5, 18, 2, 9, 18, 26)
    box("A", 6, 17, 3, 8, 27, 27)
    box("N", 9, 14, 8, 11, 20, 25)        # backpack
    box("W", 7, 16, 1, 1, 23, 24)
    box("R", 10, 13, 1, 1, 20, 23)
    box("N", 2, 21, 4, 7, 23, 25)         # shoulders
    for x in (1, 19):
        box("W", x, x + 3, 3, 8, 23, 26)
        box("N", x + 1, x + 2, 4, 7, 15, 22)
    box("A", 0, 3, 2, 8, 14, 19)
    box("N", 1, 3, 3, 7, 12, 13)
    box("A", 20, 23, 1, 8, 15, 20)        # right edge forearm marker
    box("R", 20, 23, 1, 8, 17, 18)
    box("N", 21, 23, 2, 7, 13, 14)

    box("N", 9, 14, 4, 7, 28, 29)         # neck and helmet
    box("W", 7, 16, 2, 9, 30, 36)
    box("W", 8, 15, 3, 8, 37, 37)
    box("N", 7, 16, 1, 2, 32, 34)
    for x in (9, 13):
        box("E", x, x + 1, 1, 1, 33, 34)
    box("R", 8, 9, 4, 7, 38, 39)          # off-centre crest

    # Front is seen from -Y, left from +X and top from +Z.
    def pixel(ray):
        return next((model[p] for p in ray if p in model), ".")

    xs, ys, zs = range(width), range(depth), range(height)
    front = ["".join(pixel((x, y, z) for y in ys) for x in xs) for z in reversed(zs)]
    left = ["".join(pixel((x, y, z) for x in reversed(xs)) for y in ys) for z in reversed(zs)]
    top = ["".join(pixel((x, y, z) for z in reversed(zs)) for x in xs) for y in reversed(ys)]
    return {
        "size": [width, depth, height], "origin": [0, 0, 0],
        "coverage": 0.5, "cellsPerPixel": 1,
        "views": [{"view": side, "rows": rows, "legend": legend}
                  for side, rows in (("front", front), ("left", left), ("top", top))],
    }


def fixtures():
    stair = json.loads(STAIR.read_text())
    yield "stair", stair

    coloured = deepcopy(stair)
    del coloured["palette"]
    for view, slot in zip(coloured["views"], (7, 11, 17)):
        view["legend"] = {"x": slot}
    coloured["views"][0]["rows"][0] = "R..."
    coloured["views"][0]["legend"]["R"] = 253
    yield "coloured", coloured

    shifted = deepcopy(stair)
    shifted["views"][0]["rows"] = ["." + row[:-1] for row in stair["views"][0]["rows"]]
    yield "shifted", shifted

    contradictory = deepcopy(stair)
    contradictory["views"][0]["rows"] = ["x...", "....", "...."]
    contradictory["views"][1]["rows"] = ["...", "...", "xxx"]
    yield "contradictory", contradictory

    yield "negative-origin", {**stair, "origin": [-9, 3, -2]}
    # A narrower front and wider side force both positive and negative placement.
    yield "offset", {**stair, "size": [6, 3, 4], "views": [
        {"view": "front", "rows": ["x..", "xx"]},
        {"view": "side", "rows": ["..x.", "x x"]},
    ]}

    mirrored = deepcopy(stair)
    for opposite, view in zip(("back", "right", "bottom"), stair["views"]):
        mirrored["views"].append({"view": opposite, "rows": [row[::-1] for row in view["rows"]]})
    yield "six-sided", mirrored

    yield "duplicate", {**stair, "views": [*stair["views"], stair["views"][0]]}
    yield "outside-world", {**stair, "origin": [1021, 0, 0]}
    yield "figure", figure()


def sweep():
    """Additional ordered masks for differential testing, separate from the demo."""
    rng = Random(20261220)
    axes = {"front": (0, 2), "back": (0, 2), "left": (1, 2), "right": (1, 2),
            "top": (0, 1), "bottom": (0, 1)}
    for i in range(50):
        size = [rng.randint(2, 6) for _ in range(3)]
        views = []
        for side in rng.sample(list(axes), k=2 + i % 5):
            u, v = axes[side]
            width = size[u] + rng.randint(-1, 1)
            height = size[v] + rng.randint(-1, 1)
            rows = ["".join(rng.choice("AABC.") for _ in range(width)) for _ in range(height)]
            views.append({"view": side, "rows": rows, "legend": dict(zip("ABC", rng.sample(range(1, 256), 3)))})
        yield f"sweep-{i:02d}", {"size": size, "origin": [rng.randint(-5, 5) for _ in size],
                                "coverage": (0, 0.5, 1)[i % 3], "cellsPerPixel": 1, "views": views}


def read_box(spec):
    region = {}
    for axis, low, count in zip("xyz", spec["origin"], spec["size"]):
        region[axis + "0"] = low
        region[axis + "1"] = low + count - 1
    return region


def native_replies(binary, cases):
    """One JSONL run. Reset before every case, then read the same active document."""
    messages = [
        {"id": 0, "method": "initialize", "params": {
            "protocolVersion": PROTOCOL, "capabilities": {},
            "clientInfo": {"name": "spritejank-reference", "version": "1"},
        }},
        {"method": "notifications/initialized"},
    ]
    for case in cases:
        spec = case["input"]
        for tool, args in (("new_document", {}), ("carve_from_views", spec),
                           ("get_voxels", read_box(spec))):
            messages.append({"id": len(messages) - 1, "method": "tools/call",
                             "params": {"name": tool, "arguments": args}})
    payload = "".join(json.dumps({"jsonrpc": "2.0", **msg}) + "\n" for msg in messages)
    proc = subprocess.run([binary, "mcp"], input=payload, text=True, stdout=subprocess.PIPE,
                          check=True, timeout=60)
    lines = proc.stdout.splitlines()
    if len(lines) != 1 + 3 * len(cases):
        raise ValueError(f"Unexpected number of native replies: {len(lines)}")
    for index, line in enumerate(lines):
        reply = json.loads(line)
        if reply.get("id") != index or "error" in reply:
            raise ValueError(f"Invalid native reply for request {index}: {reply}")
        result = reply["result"]
        if index == 0:
            if result["serverInfo"] != {"name": "Froxel", "version": "0.8.0"}:
                raise ValueError(f"Unexpected reference engine: {result['serverInfo']}")
            continue
        text = result["content"][0]["text"]
        yield {"error": text} if result["isError"] else json.loads(text)


def normalize(name, spec, reset, summary, readback):
    """Verify independent geometry constraints before recording a native result."""
    def check(condition, detail):
        if not condition:
            raise ValueError(f"{name}: {detail}")

    check(reset.get("ok"), f"new_document failed: {reset}")
    check("error" not in readback, readback.get("error"))
    errors = {"duplicate": "two views look from the front",
              "outside-world": "coordinate outside the world [-1024, 1024)"}
    if name in errors:
        check(summary == {"error": errors[name]}, summary)
        check(not readback["cells"], "rejected request changed the fresh document")
        return summary
    check("error" not in summary, summary.get("error"))
    cells = sorted([c["x"], c["y"], c["z"], c["palette"]] for c in readback["cells"])
    points = {(x, y, z): slot for x, y, z, slot in cells}
    check(len(points) == len(cells) == summary["cells"] == summary["voxels"], "cell count")
    check(summary["size"] == spec["size"] and summary["origin"] == spec["origin"], "grid")
    bounds = None
    if points:
        bounds = {key: [fn(axis) for axis in zip(*points)] for key, fn in (("min", min), ("max", max))}
    check(summary["bounds"] == bounds, "occupied bounds")

    views = [{key: v[key] for key in ("view", "grid", "covered")} for v in summary["views"]]
    for source, report in zip(spec["views"], views, strict=True):
        rows = source["rows"]
        side = "left" if source["view"] == "side" else source["view"]
        check(report == {"view": side, "grid": [max(map(len, rows)), len(rows)],
                         "covered": sum(ch not in ". " for row in rows for ch in row)}, report)

    result = {"cells": cells, "size": summary["size"], "bounds": bounds, "views": views}
    if name.startswith("sweep-"):
        return result

    # Check hand-designed fixtures independently. The three redundant opposite
    # masks in six-sided must preserve exactly the same occupied coordinates.
    if name == "offset":
        occupancy = {(1, 1, 1), (1, 1, 0), (2, 1, 0)}
    else:
        front, left, top = [v["rows"] for v in spec["views"][:3]]
        ox, oy, oz = spec["origin"]
        width, depth, height = spec["size"]
        occupancy = {
            (ox + x, oy + y, oz + z)
            for x in range(width) for y in range(depth) for z in range(height)
            if "." not in (front[-1-z][x], left[-1-z][y], top[-1-y][x])
        }
    check(occupancy == points.keys(), "mask intersection")
    if "palette" in spec:
        check(all(slot == spec["palette"] for slot in points.values()), "fixed palette")
    if name == "stair":
        check(len(points) == 11 and (0, 0, 2) in points and (3, 2, 0) in points, "stair corners")
    if name == "coloured":
        check(points[0, 0, 2] == 253 and points[0, 0, 0] == 7, "front colour priority")
        check(set(points.values()) == {7, 11, 17, 253}, "side or top colour missing")
    if name == "figure":
        for p, slot in [((8, 4, 39), 253), ((23, 1, 17), 253), ((9, 1, 33), 255)]:
            check(points.get(p) == slot, f"missing marker at {p}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--froxel", type=Path, help="Path to the pinned Froxel 0.8.0 executable")
    mode.add_argument("--inputs-only", action="store_true", help="Emit cases without expected results")
    parser.add_argument("--sweep", action="store_true", help="Use extra differential cases")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()

    cases = [{"name": name, "input": spec} for name, spec in (sweep if args.sweep else fixtures)()]
    if args.froxel:
        replies = list(native_replies(args.froxel.resolve(strict=True), cases))
        for i, case in enumerate(cases):
            case["expected"] = normalize(case["name"], case["input"], *replies[3*i:3*i+3])
    args.output.write_text(json.dumps(cases, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
