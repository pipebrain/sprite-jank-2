# Kestrel · Gate 1

Open `dist/Kestrel.html` directly in Chromium. It starts offline and uses the [verified Rust/WASM kernel](../froxel-wasm/README.md) in a local Web Worker. No server, account or model provider is required.

[Clean model](evidence/desktop.png) · [Shifted side](evidence/shifted.png) · [Phone width](evidence/mobile.png) · [Reconstruction results](evidence/browser.json) · [Edit results](evidence/viewport.json)

## Try the correction

1. Select **Try shifted side**. The side PNG moves up three pixels in a copy of the example. Pink marks lost coverage. The feet and the visor show the effect of the mismatch.
2. With Side selected, enter **3** in the Y offset and press Return. All three masks should match and the volume should return to 8,321 cells. Undo brings the mismatch back. Exclude Side with its eye control to see the cost of dropping that constraint.
3. Select a view and use **Edit mask** to paint or clear pixels. Apply a stroke, undo it or cancel the dialog. The import button beside References assigns a local PNG to a chosen view. Each reference can move independently. X increases rightward, Y downward. Small references sit at bottom centre in vertical views and at the centre in the top view.
4. Drag the 3D model to orbit or scroll to zoom. Use **1–4** for orbit, add, erase or paint. Click a visible voxel to paint or erase it. Add places a cell against the selected face or on the empty ground plane. Selecting a swatch switches to paint unless adding.
5. Undo with Ctrl/⌘ Z and redo with Ctrl/⌘ Shift Z. The editor keeps 64 changes in memory. **Export JSON** records the labelled reference pixels, offsets, enabled views, palette, occupied cells, coordinate overrides and scores. Downloaded examples from the UI tests are in `.local/qa/gate1/` at the repository root. Kestrel exports a snapshot. To continue editing, open it in the [workspace](../workspace/README.md#create-and-save-a-model) and save an editable voxel project. Kestrel itself has no project loader.

## What the scores measure

Kestrel is a [procedurally authored](fixture.js) 45-voxel-tall survey robot. Its red antenna and opposite wrist marking distinguish the sides. The grid is 32 × 20 × 48, the model faces −Y and +Z is up. [Generation](generate.mjs) writes three real RGBA images in `dist/fixtures/`. Front is 32 × 48, Side is 20 × 48 from +X (Froxel calls this `left`), and Top is 32 × 20. Slot zero is empty. Twelve opaque colours are available. Imports use one cell per pixel, nearest RGB palette matching and alpha ≥128. Transparent PNGs must fit the assigned grid and be at most 4 MiB.

The [browser](runtime.js) decodes all three images before reconstruction. The [worker request](model.js) contains only view masks, palette legends and grid settings. The original 7,006-cell volume, also written to `dist/fixtures/truth.json`, enters the evaluation path separately. The browser hides that comparison for user imports.

| Case | Hull cells | Missing / extra mask pixels | Mask IoU | Missing / extra voxels | Volume IoU |
| --- | ---: | ---: | ---: | ---: | ---: |
| Clean | 8,321 | 0 / 0 | 100% | 0 / 1,315 | 84.20% |
| Side shifted up 3 px | 7,789 | 49 / 0 | 96.97% | 1,068 / 1,851 | 67.04% |
| Shifted side excluded | 10,479 | 0 / 0 | 100% | 0 / 3,473 | 66.86% |
| Side offset Y +3 | 8,321 | 0 / 0 | 100% | 0 / 1,315 | 84.20% |

Mask IoU divides summed overlap by summed union over enabled views. Clipped target pixels count as missing. The clean masks cover 764 front, 469 side and 382 top pixels. The shifted copy loses 42 front and 7 side pixels. Realignment reproduced the exact clean XYZ and colour hash. Volume IoU measures overlap of occupied XYZ coordinates with the original. A perfect silhouette still leaves 1,315 additional cells because those projections cannot expose every recess. Colours use distance from the visible hull surface along each ray. Ties prefer front, then side, then top. Hidden colours are estimates.

## Editing and safety

The [viewport](viewport.js) draws visible geometry and face IDs into the same spans. Preview lighting leaves material slots unchanged. Edits apply to rest-space coordinates after reconstruction and survive alignment changes. History includes reference replacement, mask edits, calibration, example changes and voxel edits. If references have no intersection, the previous model stays visible with a warning. Export and voxel edits pause until the conflict is resolved. Deliberate manual edits can still remove cells.

No rig, motion, GLB or game package is generated here. The [Gate 0](../gate0/README.md) playback evidence belongs to Beacon Courier. The reconstructed Kestrel still needs the later rig and game checks.

## Build and verify

Build [the spike](../froxel-wasm/README.md) first if its local distribution is absent. The [builder](build.py) verifies the worker and WASM digests, checks npm versions against the v1 lockfile, generates rasters and evaluation data in a temporary directory, then produces the static site and portable HTML. It uses the existing web dependencies. Set `WEB_MODULES` to the directory containing the locked packages if they are installed outside `web/node_modules`.

From this directory, use Node 26, Python 3, Vite 6.4.6 and Playwright for Node with Chromium. Set `NODE_PATH` and `CHROMIUM_PATH` if using an external Playwright installation and browser.

```sh
node --test qa/*.test.js
python3 -B build.py
node qa/browser.cjs
node qa/viewport.cjs
```

The [browser check](qa/browser.cjs) exercises the portable file offline from startup and the static files under a simulated `/SpriteJank/reconstruction/` path. It checks the exact intersection across 30,720 grid positions and every assigned colour independently from downloaded JSON. It also tests offsets, exclusion, a completely conflicting reference, image import, an oversized image, mask editing and history. The [viewport check](qa/viewport.cjs) verifies mouse and emulated touch input through exported cell differences, orbit, grid, zoom, mask aspect ratio and camera reset. These checks use Chromium. They do not establish support for a second browser or physical touch device.
