# Browser reconstruction spike

**PASS on Dec 20, 2026. Recommendation for Dec 24 — proceed to M1 Gate 0 with Rust/WASM for mask intersection and palette assignment.** The two-day experiment planned for Dec 22–23 ran early once the tools and network were available. It took under one day. All 60 comparisons passed. A TypeScript fallback for this operation is unnecessary. The subsequent [Gate 0 audit](GATE_0.md) covers the shared frame manifest and packaging tests in Doom and FLARE.

[Run the lab](../../prototypes/froxel-wasm/README.md) · [Desktop view](../../prototypes/froxel-wasm/evidence/desktop.png) · [Narrow viewport](../../prototypes/froxel-wasm/evidence/mobile.png) · [Measurements](../../prototypes/froxel-wasm/evidence/browser.json)

## What passed

1. **Native reference.** Built unchanged Froxel 0.8.0 for Apple Silicon with the pinned lockfile, optional CLIP disabled and an unoptimised dev profile. All 32 tests selected by `silhouette::tests::` passed. The [capture code](../../prototypes/froxel-wasm/reference.py) starts the CLI in headless MCP mode. It resets an in-memory document per input, calls `carve_from_views` and reads the same session with `get_voxels`. Reading the cells directly avoids a file round trip changing the origin.
2. **Host and WASM.** All five Rust tests passed. The [adapted kernel](../../prototypes/froxel-wasm/src/hull.rs) compiled for both macOS and `wasm32-unknown-unknown`. Both builds matched every ordered `[x,y,z,slot]` tuple, grid size, occupied bound, per-view grid and coverage count, or the exact expected error. The browser worker receives only input bytes. The main thread compares the returned data with the independent native recording.
3. **Offline operation.** The static build ran at `/SpriteJank/probe/` in Chromium with service workers blocked. Six local files loaded, including one WASM module. After disconnecting, all ten named cases matched for 30 repeats each. A separate set of 50 additional inputs also matched. Changing only the stair colour caused the comparator to fail as intended. The standalone HTML opened directly from disk in a fresh offline context and matched all ten cases, with embedded notices. It uses a classic blob worker because the initial module worker failed under `file://`. The static site uses an ES module worker.
4. **Failure handling.** Invalid size, overflowing origin, palette zero, unsupported scaling and depth options were rejected. The worker remained usable. A duplicate view and out-of-world occupied cell gave the same errors as Froxel and left the fresh native document empty. Empty padding beyond a world edge remains valid. Conflicting silhouettes returned an empty list and null bounds.

## Test cases

The [ten recorded inputs and outputs](../../prototypes/froxel-wasm/evidence/reference.json) use original masks. The separate [seeded cases](../../prototypes/froxel-wasm/evidence/sweep.json) vary orientation, ordering, placement, coverage and slot legends for two through six views. Forty-seven have occupied cells and three have empty intersections.

| Input | Native, host and browser result |
| --- | --- |
| [Stair](../../tools/qa/fixtures/stair.json) | 11 cells in layers of 7, 3 and 1. The top is (0,0,2) and the opposite bottom corner is (3,2,0). All use slot 7. |
| Coloured stair | 11 cells. Slots 7, 11, 17 and 253 exercise nearest surfaces and equal-distance ties. |
| Shifted front | 11 cells, different coordinates. Comparing counts alone would miss the difference. |
| Conflicting views | Empty intersection with no occupied bounds. |
| Negative origin | 11 cells translated by (−9,3,−2). |
| Unequal mask widths | Three cells at (1,1,0), (2,1,0) and (1,1,1). Covers centring, cropping, short rows, spaces and the side alias. |
| Six cardinal views | Same 11 cells as the three original stair views. |
| Duplicate front, outside world | Two separate rejected requests. |
| Survey robot | A 24 × 12 × 40 box, 1,082 covered mask pixels, 4,339 occupied cells and five palette slots. Includes a slot-255 eye and asymmetric forearm and crest markers. |

## Measurements

Apple M2, macOS arm64, headless Chromium 141.0.7390.37, Playwright 1.63.0. The [test harness](../../prototypes/froxel-wasm/verify.cjs) records averages over 30 warm requests per case. Each cold timing is a single observation. The worker took **7.1 ms** to become ready after the recording loaded, including **3.7 ms** for WASM initialisation. The module was **198,213 bytes** or **64,442 bytes** gzip compressed. The complete portable HTML was **368,577 bytes**.

| Input | Request / response bytes | Mean compute | Mean round trip | Mean messaging overhead |
| --- | ---: | ---: | ---: | ---: |
| Stair | 223 / 308 | 0.017 ms | 0.033 ms | 0.017 ms |
| Robot | 2,299 / 52,816 | 0.843 ms | 0.880 ms | 0.037 ms |

Compute includes binding copies and JSON handling inside the WASM call. The round trip runs from posting the transferable buffer to receiving the reply. Their difference includes worker scheduling and message transfer. These measurements omit main-thread JSON handling, comparison and canvas drawing. Fractions of a millisecond are sensitive to browser timer resolution. Linear memory grew from 1,114,112 bytes at startup to 1,441,792 bytes after the first robot and stayed there through all measured repeats. JS heap, peak process memory, frame rates, other browsers and physical phones remain unmeasured.

## Dependencies and reproducibility

- [Build and recapture instructions](../../prototypes/froxel-wasm/README.md) cover the version pins, original source and offline path. A second capture is checked against saved results. The local development executable is `.local/qa/spike/froxel`, SHA-256 `10a6e559635de1ca1f53b10c19c993822d0893c98efb409b1dcd44f93e716371`. The original Cargo.lock SHA-256 is `da7d82133074a3a5082bef95b25ac907a4505b881fd74953dfb1c53b477b3259`. The executable, desktop packages and games stay outside the browser bundle.
- [Cargo inventory](../../prototypes/froxel-wasm/evidence/dependencies.tsv) lists the two resolutions, including their roots and build-time crates. The native macOS resolution has 240 packages including the patched eframe, egui-wgpu and winit, and native-only dependencies such as smartstring and epaint_default_fonts. The [spike lockfile](../../prototypes/froxel-wasm/Cargo.lock) resolves 18 external packages. Direct dependencies are serde 1.0.230, serde_json 1.0.157 and wasm-bindgen 0.2.130. The lab includes the MIT notices and the additional Unicode notice for unicode-ident.
- The [request validator](../../prototypes/froxel-wasm/src/lib.rs) accepts explicit ASCII row masks at one cell per pixel with a fixed slot or integer legend. It preserves view order, axis orientation, centring and bottom alignment, nearest-surface colour ties and occupied-world checks. Unsupported modes fail explicitly. Image decoding, arbitrary scaling, RGB quantisation, calibration, depth, smoothing, shell, editing, rigging, rendering for game profiles and engine packaging remain outside this proof. See the [module map](FROXEL_MODULES.md) for subsequent work.

## Source and adaptation boundaries

The [pinned tree](https://github.com/theromis/Froxel/tree/dfefdb6490011fe324f4585aac5e7e176ee4b982) identifies version 0.8.0. The local snapshot has 935 files checked against the Git blob IDs, including all 231 files under `src/` and 169 under `tests/`. Only `fastlane/` and `docs/images/` are omitted. The original [MIT notice](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/LICENSE) names Roman Vasilyev (2026). The [copy in the lab](../../prototypes/froxel-wasm/LICENSE-FROXEL) is byte-identical. Both browser builds carry the full notices.

| Step | Source at this revision | What belongs in the browser |
| --- | --- | --- |
| Entry | `src/main.rs:289–307`, `src/cli.rs:480–642`, `src/ops/mod.rs:172` | Keep the headless CLI as a reference. The CLI resolves the tool name, creates a session, invokes `remote::apply` and optionally writes a VOX. The library includes the application and requires the Android feature. |
| Request | `src/remote.rs:485`, `src/remote/silhouette.rs:23–198,502–556` | Skip paths, session writes, fill modes, editor history and command transport. Supply validated image buffers, per-view orientation, grid size, origin, coverage and palette directly. |
| Masks | `src/tools/silhouette.rs:112–169,202–281,366–464` | Preserve area-weighted coverage, row orientation and registration. Front image right/down is +X/−Z. Left (also called side) is +Y/−Z. Top is +X/−Y. Horizontal placement is centred, vertical placement bottom-aligned. |
| Hull | `src/tools/silhouette.rs:603–899` | The CPU loop intersects all masks. It accepts 2–6 distinct cardinal views, or one with depth. Colour uses the nearest visible surface, with earlier views winning equal distances. Palette index 0 means empty. Return integer coordinates and slots. |
| Dependencies | `src/state/mod.rs:13`, `src/tools/depth.rs:43,365,821`, `src/tools/sculpt.rs:13,530–684` | `Cell` is three signed 32-bit coordinates. Depth calibration and smoothing are compile-time references even when disabled at runtime. Keep the depth module and the smoothing functions, or explicitly reject omitted modes in the experiment. Neither path through the simple hull requires the editor or GPU. |
| Ownership | `src/remote/silhouette.rs:37–103`, `src/remote.rs:505–511,1424–1446` | A carve reply only reports summary metrics. Read back the actual occupied cells via `get_voxels` on the same session. SpriteJank must assign stable part/cell IDs and keep edits, undo and output profiles separate. |

Upstream caps the hull at 4,000,000 cells and smoothing at 2,000,000. Both shell and smoothing allow up to 64 passes. The spike restricts each axis and mask side to 128, the box to 100,000 cells and the input buffer to 256 KiB. Froxel limits `get_voxels` to 100,000 returned cells. The smaller box guarantees a complete readback. These experimental limits have no bearing on final project size.
