# Gate 0 source and asset audit

Checked 2026-12-20 UTC. The [SHA-256 inventory](planning/provenance.json) covers all eight tracked v1 PNG and palette paths, the built web package, selected source files, dependency locks, the reconstruction fixtures and local QA data. [Upstream pins](planning/upstreams.json) identify the revisions. The inventory establishes file identity. Some artwork credits remain open.

## Existing SpriteJank package

| Material | Evidence and disposition |
| --- | --- |
| Code and starter actor | [SpriteJank v1](https://github.com/pipebrain/SpriteJank/tree/663075b5193ee3f03c98ee205264377823c56b1e) carries the [MIT notice](../../LICENSE) for pipebrain, 2026. The [browser engine](../../web/src/engine/browser-engine.js) draws the Iron Skull Sentinel sheets procedurally in `synthesizeProceduralDemoSheets`. No imported actor sheet or personal project is part of the tracked package. |
| Banner, logo and favicon | The [initial handoff](https://github.com/pipebrain/SpriteJank/blob/8ace0cf95559ea312153afe5dfe001559e871b07/HANDOFF.md#L3-L12) identifies the Checkerboard Slicer design and its PLAYPAL conversion. The 760 × 332 banner is in `docs/assets`. The 64 × 64 emblem and 32 × 32 favicon match their copies in `web/public` and `src/sprite_gen/static`. The files contain no author metadata. The original artwork source, creator credit and permission for reuse remain unconfirmed. Preserve the v1 baseline and resolve those details before reusing the branding publicly. |
| Palette | The v1 README calls it Doom II palette 0. The first copy entered `src/sprite_gen/data` at `8ace0cf`. The static copy followed at `21a80b7` and the web source at `663075b`. All three match the first 768 bytes of PLAYPAL in both Freedoom 0.13.0 IWADs. The original extraction history remains unknown. Use the verified Phase 2 source below for new packages. |
| Web dependencies | [npm lock](../../web/package-lock.json) pins six production packages. React, React DOM and scheduler carry Meta's MIT notice. Lucide React's ISC notice credits Lucide Contributors and Cole Bemis for Feather portions under MIT. Dockview and dockview-core 4.13.1 identify MIT in their manifests and distribution headers. Both installed package roots lack full notices. Collect the corresponding license text before redistributing those components. [Baseline checks](V1_AUDIT.md) cover the Python environment, Vite build and existing package versions. |

## QA inputs and credits

- **Freedoom 0.13.0.** Both extracted IWADs and all three notice and credit files match the [release ZIP](https://github.com/freedoom/freedoom/releases/tag/v0.13.0) byte for byte. The published digest matched. Its signature was not separately authenticated. Under `.local/games/freedoom-0.13.0/`, `COPYING.txt` carries the three-clause BSD terms for Contributors to the Freedoom project, © 2001–2024. `CREDITS.txt` lines 5–9 credit Colin Phipps for binary lumps including PLAYPAL. Keep the full notice with the palette and record this credit. Music has separate entries in `CREDITS-MUSIC.txt`. The Phase 2 palette uses the first 256 RGB triples of lump 352, counting from zero.
- **FLARE 1.15.** The Mac image matched the local release metadata. The [FLARE audit](FLARE_AUDIT.md) separates the engine, game data and campaign. No individual art asset was selected here. The campaign's general credit information leaves asset-specific authorship, source paths, modifications and attribution to be recorded when selecting any demo art.
- **Reconstruction lab.** The [stair masks](../../tools/qa/fixtures/stair.json), [procedural survey robot and seeded cases](../../prototypes/froxel-wasm/reference.py) are original SpriteJank test inputs. Their diagnostic colours come from the lab viewer. Native Froxel supplied the expected cells and errors. The adapted algorithm retains [Roman Vasilyev's MIT notice](../../prototypes/froxel-wasm/LICENSE-FROXEL), byte-identical to the pinned source. [Lab build instructions](../../prototypes/froxel-wasm/README.md) describe recapture and bundled notices.

## Recheck offline

Run from the repository root with Python 3.12+ and the [local QA inputs](README.md). On a clean checkout, use only the first two groups to check the project files.

```sh
python3 -B - <<'PY'
import hashlib, json, struct
from pathlib import Path
pins = json.loads(Path('docs/spritejank-2.0/planning/provenance.json').read_text())
groups = ['v1', 'lab', 'localQA']
for group in groups:
    for path, expected in pins[group].items():
        with open(path, 'rb') as stream:
            assert hashlib.file_digest(stream, 'sha256').hexdigest() == expected, path
    print(group, len(pins[group]), 'matched')
if 'localQA' in groups:
    p = pins['phase2Palette']
    with open(p['source'], 'rb') as wad:
        magic, count, directory = struct.unpack('<4sII', wad.read(12))
        assert magic == b'IWAD' and p['zeroBasedDirectoryIndex'] < count
        wad.seek(directory + 16 * p['zeroBasedDirectoryIndex'])
        start, size, name = struct.unpack('<II8s', wad.read(16))
        assert name.rstrip(bytes(1)).decode() == p['lump']
        assert start == p['offset'] and size >= p['length']
        wad.seek(start)
        assert hashlib.sha256(wad.read(p['length'])).hexdigest() == p['sha256'] == pins['v1']['web/public/playpal.lmp']
    print('Phase 2 palette matched')
PY
```
