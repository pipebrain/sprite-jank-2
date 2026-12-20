"""Unpack only the known fixture, check the browser export, and test the Doom runtime."""
import json
from hashlib import sha256
from pathlib import Path
import zipfile

import doom
import flare

LAB = Path(__file__).resolve().parents[1]
ROOT = LAB.parents[1]
OUT = ROOT / ".local/qa/gate0"
EVIDENCE = LAB / "evidence"


def check(ok, name):
    if not ok:
        raise ValueError(name)


def verify():
    browser = json.loads((EVIDENCE / "browser.json").read_text())
    download = OUT / "Beacon-Courier.zip"
    check(sha256(download.read_bytes()).hexdigest() == browser["archiveSha256"], "Stale ZIP")
    mod = "flare/mods/spritejank_smoke/"
    expected = {
        "manifest.json", "source.json", "profiles.json", "NOTICES.txt",
        "doom/probe.wad", "doom/report.json", "flare/report.json", mod+"settings.txt",
        *(f"{mod}animations/avatar/male/{gfx}.txt" for gfx in flare.SLOTS),
        *(f"{mod}images/spritejank/{layer}.png" for layer in set(flare.SLOTS.values())),
    }
    with zipfile.ZipFile(download) as archive:
        names = archive.namelist()
        check(set(names) == expected and len(names) == len(expected), "Unexpected ZIP layout")
        check(sum(i.file_size for i in archive.infolist()) < 4*1024*1024, "Excessive package size")
        entries = {key: archive.read(key) for key in names}
    check(entries["manifest.json"] == (OUT/"downloaded-manifest.json").read_bytes(), "Manifest mismatch")
    check(entries["NOTICES.txt"] == (LAB/"dist/NOTICES.txt").read_bytes(), "Missing notices")
    for slot, path in [("source.json","core/beacon.json"),("profiles.json","profiles.json")]:
        check(json.loads(entries[slot]) == json.loads((LAB/path).read_text()), "Stale " + slot)
    for key, data in entries.items():
        file = OUT/key
        check(file.resolve().is_relative_to(OUT.resolve()), "Outside output")
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_bytes(data)
    iwad = ROOT/".local/games/freedoom-0.13.0/freedoom2.wad"
    summary = {"archiveSha256":browser["archiveSha256"], "fileCount":len(entries),
               "doom":doom.validate(OUT,iwad), "flare":flare.verify(OUT)}
    check(summary["doom"]["revision"] == summary["flare"]["revision"] == browser["revision"], "Wrong revision")
    check(summary["doom"]["uniqueWalkPatches"] == 48, "Duplicate walk patches")
    summary["doom"]["runtime"] = doom.run(OUT,iwad,"chocolate-doom")
    summary["flare"]["runtime"] = "Separate test via qa/flare_runtime.py. Compare archiveSha256 in flare-runtime.json."
    (EVIDENCE/"readback.json").write_text(json.dumps(summary,indent=2)+"\n")
    print(json.dumps(summary,indent=2))


if __name__ == "__main__":
    verify()
