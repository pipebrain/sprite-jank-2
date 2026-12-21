# Gate 0 · Integration decision

**Gate 0 passed on Dec 20, 2026.** Chocolate Doom and FLARE Empyrean both played the original courier from one browser export. The first FLARE run exposed a 45° facing error. With the isometric row mapping corrected, all eight headings followed travel. The shared frame contract is ready for the Gate 1 reconstruction experiment.

[Run or rebuild Beacon Courier](../../prototypes/gate0/README.md) · [Desktop capture](../../prototypes/gate0/evidence/desktop.png) · [Phone-width capture](../../prototypes/gate0/evidence/mobile.png) · [Browser results](../../prototypes/gate0/evidence/browser.json) · [Independent readback](../../prototypes/gate0/evidence/readback.json)

## Decision record

Keep one generic renderer and give packaging code a versioned frame manifest with read-only access to rendered pixels. The target differences that motivated this boundary are visible in the lab. One eight-sample walk becomes six chase pictures per direction in the stock Doom slot and eight movement pictures per direction in FLARE. Doom quantisation changes turquoise armour to green. FLARE retains the authored RGB values and draws the beacon separately.

| Choice | Code and reason |
| --- | --- |
| Reuse | Keep v1's [browser codec](../../web/src/engine/browser-wad.js) for palette lookup, patch encoding, map and WAD writing, inspection and ZIP creation. Use the existing React, TypeScript and Vite toolchain in an isolated build. v1 code, saves and Pages workflow stay unchanged. |
| Adapt | The separate [Froxel experiment](FROXEL_SPIKE.md) supports a small WASM worker for registered row-mask reconstruction. The gate uses directly authored shapes so packaging and reconstruction can fail independently. Connecting the two belongs to the reconstruction work. |
| Create | The [original courier](../../prototypes/gate0/core/beacon.json), [orthographic renderer](../../prototypes/gate0/core/render.js), [manifest builder](../../prototypes/gate0/core/manifest.js), [validated recipe](../../prototypes/gate0/profiles.json), [adapter registry](../../prototypes/gate0/adapters/registry.js) and two target writers live in the prototype. The UI only plays this fixture and exports tests. |
| Keep separate | Native executables, IWAD, campaign and user projects stay outside the app and archive. The animation is an eight-sample procedural gait on boxes. It has no solved rig, skinning, persistent voxel identities or hand socket. |

## Frame contract, version 1

- `makeBundle(source, recipe)` returns a deeply frozen manifest and `read(frameId, pass)`. Each read returns a fresh RGBA buffer. Only the registry selects the target-specific code. The core imports only other core modules. A Node test watches module resolution to enforce this property.
- Canonical JSON with sorted object keys and preserved arrays supplies independent SHA-256 identities for the asset, clip and profile. Frame IDs combine the projection, heading and sample index. The manifest provides explicit camera angles, scale, pixel aspect, canvas, untrimmed crop, ground pivot, layer order, original colour table and pass hashes. The adapters have no access to editable geometry or the render loop.
- +X points right, +Y towards the back, +Z up. South faces the viewer. Increasing yaw turns the actor towards screen left. The eight headings are unmirrored. Times are absolute milliseconds from the loop start, sampled at `i × 533 / 8`. Screen storage starts at the top left. Rows run down. Colours use straight-alpha sRGB with binary coverage.
- Each projection has 64 frames. Each frame has body, gear and flat passes on one canvas. The ray test resolves the closest surface independently for each layer and for the whole character. The packer compares ordered layers against the flat result. Initial southeast overlap failed this test. Moving the floating beacon clear of the forearm fixed it. A deliberately reversed order still fails in the test suite.
- The profile validator limits view and pixel counts, checks finite dimensions and camera settings and rejects unknown fields. The adapters check their own projection, timing, yaw, coverage of required frames, offsets and pixel hashes. The archive rejects stale asset, clip or profile revisions, collisions and unsafe paths. The ZIP contains source, recipe, manifest, notices, target files and reports. Raw buffers are regenerated from the fixture on reload. No general project importer is exposed.
- A changed armour colour produced new WAD and body PNG bytes while the clip and beacon sheet stayed identical. Rebuilding from the saved fixture reproduced all uncompressed files. This proves reproducibility for the same renderer and environment.

## Acceptance evidence and limits

| Area | Observed result |
| --- | --- |
| v1 | Repeated the [baseline](V1_AUDIT.md) in a temporary checkout. Python passed 14 tests with one personal-project test excluded. All tracked static bytes matched a clean build. Two browser archive reloads reproduced both Vanilla and ID24 WAD hashes. |
| Offline | Chromium 141 loaded only HTML, CSS and JS from a simulated `/SpriteJank/export/` path. The direct HTML started offline. Both produced identical 90,538-byte ZIPs with 18 files. Controls, eight distinct views in each projection, scrubbing, layer toggles and downloads passed at desktop and narrow widths. No physical phone or second browser was tested. |
| Contract | Thirteen Node tests passed, including 384 pass hashes, 128 distinct flat frames, stale package rejection, layer order, unsafe paths, invalid inputs and strict-mode rejection. |
| [Doom](../../prototypes/gate0/DOOM.md) | Independently decoded 48 distinct walk patches from the browser ZIP and checked all columns, counts, anchors and index/mask hashes. Chocolate Doom 3.1.1 merged the test PWAD with Freedoom Phase 2 0.13.0, loaded MAP01 and completed a 60-tic demo with exit 0. Local captures 00, 02 and 06 show the front, turn and retreat. Capture 10 shows inherited attack art. The game retimes the walk to 24 tics. |
| [FLARE package](../../prototypes/gate0/FLARE.md) | Seven descriptors and three PNGs passed independent readback against the Brute appearance 0 loadout. All 64 movements matched per layer and as a composite across 3,642 overlapping pixels. All 208 non-movement poses use declared holds. |
| [FLARE runtime](../../prototypes/gate0/evidence/flare-runtime.json) | Played on Arrival with the overlay loaded last. Checked all eight headings and switched equipment sets. In separate copies of the save, removing item 8 changed only the 238 beacon pixels in the stance tile. All 2,666 body pixels matched. Restoration reproduced the full tile. The Mac release required temporary SDL frameworks. The stock and overlay logs both report a missing game-over image. |
| Provenance | The [audit](PROVENANCE.md) identifies remaining v1 branding, original palette history and Dockview notice questions. This prototype uses the verified Phase 2 PLAYPAL, credits Colin Phipps, includes the full Freedoom notice, and uses original artwork. No legacy logos or Dockview bundle are included. |

## Feature decisions and static layout

| Stage | Deliverable or check |
| --- | --- |
| Gate 0 | Two small independent labs with relative static paths, plus portable HTML for local review. Keep the test exports visibly labelled. Preserve both v1 targets. |
| Gates 1–3 | Calibrated reference masks and correction, then part suggestions and a tiny rigid walk. Prove persistent edits and equipment attachment against the same identity and revision model. |
| Gates 4–5 | Integrate the worker, shared depth and picking IDs, GLB, portable editable project, selectable resolution, a JSON-only generic atlas and both native runtime tests. Keep production export strict about missing animation states. |
| Later | Demo gallery and broader editing follow the first complete cross-engine proof. Advanced animation remains in Blender. |

The Gate 0 plan proposed `/SpriteJank/export/` and `/SpriteJank/reconstruction/` as test subpaths with relative asset URLs. These are examples. Keep the WASM module beside its worker. Neither lab requires an API proxy, service worker, online asset or native process. Gate 0 did not publish a build. See the [development overview](README.md) for the later Kestrel release and Pages workflow.
