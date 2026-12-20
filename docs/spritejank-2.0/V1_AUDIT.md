# SpriteJank v1 baseline

Checked 2026-12-20 UTC at `663075b5193ee3f03c98ee205264377823c56b1e`. Python 3.12.16 and Node 26.14.0 ran in a disposable copy with synthetic data. These checks cover CLI output and the JavaScript codecs. They do not establish browser interaction or game playback.

**The primary risk is incorrect frame accounting.** With five poses in the six-pose IN strip, both compilers reuse the last pose. The CLI reported all 46 frames as real. Validate source columns before filling missing frames and preserve the source of each substitute in the export manifest.

## What needs to survive

| Area | Source and behavior |
| --- | --- |
| Browser | `web/src/store/StudioContext.tsx:318–351` probes `./api/meta` unless `?static=1` forces the local backend. `web/src/engine/browser-engine.js:375–395` loads the relative palette and seeds IndexedDB (`spritejank_hosted_v1`) with a procedural demo on first use. Keep saved projects and the per-sprite undo/redo workflow in `PixelEditorPanel.tsx`. |
| CLI and FastAPI | `src/sprite_gen/cli.py` supplies both console entry points. `project.py:528–711` and `browser-engine.js:487–623` handle alignment, slicing, palette conversion, compact imports, offsets and suffix-keyed PNG overrides across engine changes. Retain the optional generation paths separately from offline operation. |
| Doom output | `src/sprite_gen/wad.py` and `web/src/engine/browser-wad.js` implement patch encoding, DeHackEd, test arenas, PWADs and directory inspection. Keep Vanilla stock slots, ID24 custom actors and each target's metadata and package layout. |
| Build and tests | `web/vite.config.ts` uses a relative base and empties the tracked `src/sprite_gen/static` directory on build. Build in isolation. `tests/test_server.py` isolates its projects. `tests/test_pipeline.py::test_real_skele_master_sheet_slicing` accesses the checkout's projects and returns early if A is missing. Count that case separately. |

## Offline measurements

The CLI ran `python -B -m sprite_gen.cli` with `PYTHONPATH` pointing to the disposable copy's `src`. Each build used `--engine id24 --slot CUSTOM --prefix BLKS` or `--engine vanilla --slot SKEL --prefix BLKS`. A separate reader checked PWAD headers, directory bounds, unique names, sprite markers, DEHACKED and the expected presence of MAP01, GAMECONF and UMAPINFO.

| Inputs | CLI real / reported fallback | Sprite entries / distinct patch payloads | Observation |
| --- | --- | --- | --- |
| Complete A–H plus IN, both targets | 46 / 0 | 46 / 46 | Structural checks passed. |
| A alone, ID24 | 5 / 41 | 46 / 5 | Fallback list reflected missing sheets. |
| Complete A–H plus five IN columns, ID24 | 46 / 0 | 46 / 45 | M0 and N0 use column 4 and have identical bytes. |

The full and `--no-sheets` CLI saves contained 58 and 49 entries. Node read and repacked both via `readZipEntries` and `createZipBytes`. Every uncompressed entry matched. CLI `load --slug` into two fresh projects then rebuilt byte-identical WADs for both targets. Active WAD SHA-256 values follow.

| Target | SHA-256 |
| --- | --- |
| ID24 | `42eab0bb46d710df1f9bdbcf1f5e28c6cd4ed52ebe00750a2f8c0d57f4fc852b` |
| Vanilla | `f084a4a8df86974612ec845c68a03a57cc95a1432e9f95b8b3e8cd4dadd0843e` |

### Reproduce the CLI fixture

Run this in a temporary source copy with an empty `projects` directory and `PYTHONPATH` set to that copy's `src`. The CLI resolves projects relative to the imported module. Use a fresh slug for every import.

```python
from pathlib import Path
import numpy as np
from PIL import Image
from sprite_gen.project import SpriteProject, STRIP_FILENAMES

for slug in ("complete", "onlya", "inincomplete"):
    project = SpriteProject.load_or_create(Path("projects"), slug)
    for k, strip in enumerate(STRIP_FILENAMES):
        if slug == "onlya" and strip != "A":
            continue
        n = 6 if strip == "IN" and slug != "inincomplete" else 5
        a = np.full((180, 88 * n, 4), 255, dtype=np.uint8)
        for i in range(n):
            x = 24 + 88 * i
            a[28:152, x:x+38] = [165, 132, 92, 255]
            a[28:52, x+4:x+34] = [96, 102, 112, 255]
            a[60+k*8:65+k*8, x+2+i*6:x+7+i*6] = [220, 20, 20, 255]
        Image.fromarray(a).save(project.sheet_path(strip))
```

```sh
python -B -m sprite_gen.cli build --project complete --engine id24 --slot CUSTOM --prefix BLKS
python -B -m sprite_gen.cli build --project complete --engine vanilla --slot SKEL --prefix BLKS
python -B -m sprite_gen.cli build --project onlya --engine id24 --slot CUSTOM --prefix BLKS
python -B -m sprite_gen.cli build --project inincomplete --engine id24 --slot CUSTOM --prefix BLKS
```

## Differences to pin before changing the exporters

| Check | Observed baseline | Gate 0 follow-up |
| --- | --- | --- |
| Import collision | `project.py:417–425` removes an existing project directory on ZIP load. `StudioContext.tsx:529–546` sends no new slug and `browser-engine.js:1008–1093` writes by slug to IndexedDB. | Default to a fresh ID, validate before writing, test that the old project is untouched. |
| Direction count | With eight requested, `wad.py:306` returned eight names and `browser-wad.js:419` returned five paired names. Both build loops still request five. | Preserve the legacy 46 entries. Require eight distinct directions for asymmetry, yielding 70 entries for the same A–N layout. |
| Fallback tracking | `project.py:643–651,894–918` and `browser-engine.js:576–580,626–646` repeat short IN strips or fill missing states from A. The browser assembly returns only lumps. | Distinguish authored, reused and missing states before slicing output is packed. Reject incomplete strict exports. |
| Pivot | The A fixture yielded five 22×72 frames. Python offsets were (10, 69) and JS offsets were (11, 69). `slicer.py:372–393` and `browser-slicer.js:530–548` round half-pixels differently. | Agree on rounding and test the same anchor in both paths. |
| Dithering | With `np.random.default_rng(42).integers(0,256,(64,64,4),dtype=np.uint8)` and defaults, 2,036 pixels were opaque. Without dither the indices, encoded patch and both test-map PWADs matched across languages using identical metadata. Dithering changed 39 indices between implementations. | JS rounds before palette lookup and Python keeps fractions. Pin the numeric policy. |
| Tall patches | A one-column solid patch of palette index 30 retained every pixel at heights 64, 128, 254, 255 and 256 in Python's own encode/decode round trip. Heights 257 and 512 both decoded to 256 opaque pixels. | Test `wad.py:194–305` against an independent reader. Keep render presets separate from target-specific limits. |

## Dependencies and source provenance

- Retain the root MIT notice for pipebrain (2026). The six non-development packages in `web/package-lock.json` matched installed versions. React and React DOM 19.3.1, scheduler 0.28.0, dockview and dockview-core 4.13.1 declare MIT. Lucide React 0.475.0 declares ISC and acknowledges Feather (MIT). Collect notices for the static build, including the upstream Dockview text absent from the installed package roots.
- Of 45 registry packages in `uv.lock`, 43 matched the installed Python environment. The two absent packages are platform-specific, colorama on Windows and httpx2-jsfetch on Emscripten. The observed NumPy, Pillow and SciPy versions were 2.5.5, 13.0.0 and 1.18.1. This inventory does not clear third-party distribution.
- The three 768-byte PLAYPAL copies in `web/public`, `src/sprite_gen/data` and `src/sprite_gen/static` share SHA-256 `fd895921b5d0a394612bb29852ed003d44d69f76dec31c0dc6b5d5fc7d63f7bb`. The v1 README describes the palette as Doom II palette 0. Record provenance and permissions for the palette, banner and icons before public distribution. Keep target palette selection independent of canonical materials.

## Independent build and browser checks

In an isolated archive of the pinned commit, TypeScript and Vite 6.4.6 rebuilt 1,689 modules. The static output matched every tracked file byte for byte. The Python suite passed 14 tests with only the project-dependent test explicitly deselected. No personal project was needed.

The [static browser smoke](../../tools/qa/v1-static-smoke.cjs) ran with Playwright 1.63.0 and Chromium 141.0.7390.37. It intercepts a simulated `/SpriteJank/?static=1` subpath, serves local files only, then disables networking. In a clean profile it loaded the procedural demo, switched the three stage presets, downloaded both saves and both test WADs, and imported each save. The exported WADs matched the originals after both reloads. No external or post-load requests or page errors were observed.

| Browser output | Result |
| --- | --- |
| Full / compact project | 68,506 / 40,725 bytes |
| Vanilla test PWAD | 60 total entries, SHA-256 `6caa1546dea6c0a602f2205f10a939468b12abcc55488f5f27ff0cda76cc0051` |
| ID24 test PWAD | 62 total entries, SHA-256 `1864558246fc838bd8c6e82a809114a1ccc9d256b910cf2d67980e23fe946798` |

Entry counts include map and metadata lumps. The browser's 46-sprite readout alone cannot establish source completeness. The smoke uses a disposable IndexedDB profile, so loading the demo over itself proves no safety guarantee for personal projects. External game playback and v2 behavior remain separate checks.

To repeat, run `node tools/qa/v1-static-smoke.cjs` from the repo root with Playwright available to Node. Set `CHROMIUM_PATH` for a specific local Chromium executable, or omit it for Playwright's configured one. The optional first argument replaces the default `src/sprite_gen/static` build directory. The test does not install dependencies.
