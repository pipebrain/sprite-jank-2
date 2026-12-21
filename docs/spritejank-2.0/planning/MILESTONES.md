# Implementation status & evidence index

**M0 and M1 Gates 0–1 passed on Dec 20.** **Workspace 1E is next.** M1 Gate 2 remains the next rigging milestone. The two sequences track different deliverables. A checked workspace feature does not close a product gate. See the [design review](DESIGN_REVIEW.md) for decisions, dependencies and gaps. Evidence dates use UTC. See the [local setup](../README.md) and [full design](../SPRITEJANK_2_0_CODEX_HANDOFF.md) for the acceptance criteria.

| Date in December 2026 | Target |
| --- | --- |
| 20–21 | Prepare an independent checkout, review v1 and Froxel code, download and verify the two public games. |
| 22–23 | Two-day WASM time box. The network was available early, so the comparison started and passed on Dec 20. |
| 24 | WASM selected for the tested kernel. Gate 0 completed early on Dec 20, including both native playback tests. |

## Workspace work before the UX atlas

- [x] Default **File → New → Empty** to 128³ within the current 2,097,152-cell limit. Keep the startup cube and saved project sizes intact.
- [x] **1A · [Sprite Processor](../../../prototypes/workspace/README.md#slice-and-review-sprite-sheets)**. Automatically slice PNG sheets, review cuts, preserve labels and pivots, save recipes and export frames. Ten local sheets produced 51 frames, including six poses on a 4,128-pixel strip. Artist review remains important for background removal and frame registration.
- [x] **1B · [Game sprite import](../../../prototypes/workspace/README.md#import-game-sprites)**. Verified both Freedoom 0.13.0 WADs and FLARE 1.15 Fantasycore + Empyrean Campaign. Review same-pose views, edit boundaries and pivots and retain native metadata in recipes and exports. The [release checker](../../../prototypes/workspace/qa/verify-game-sources.mjs) covers 2,765 Doom views and 70,897 FLARE frame slots.
- [x] **1C · [Reconstruct voxels](../../../prototypes/workspace/README.md#reconstruct-voxels)**. Register one pose across sheets and compare a strict visual hull with single-view inflation. Save the registration or open an editable voxel project. The [independent implementation check](../../../prototypes/workspace/qa/verify-reconstruction.mjs) matched all 8,321 Kestrel hull voxels and 18,391 Freedoom SKELA hull voxels. See [results and limitations](RECONSTRUCTION_REFERENCES.md#1c--baselines).
- [x] **1D · [Interactive fusion](../../../prototypes/workspace/README.md#auto-align-and-fusion)**. Auto align, cached silhouette and inflation fields, softness, relief, painted or imported XY sections, exact overrides, pins and visibility-aware colour projection. [Preview timings and limitations](RECONSTRUCTION_REFERENCES.md#1d--interactive-fusion) cover the worker and the separate GPU comparison.
- [x] **1B follow-up · [Chex Quest 3 and Duke Nukem 3D](../../../prototypes/workspace/README.md#local-release-verification)**. Embedded indexed PNGs and signed offsets restore the missing Chex family. All 821 families across five WADs loaded. Checked Duke ART data for 2,706 tiles, 62 animations and 64 directional poses from 10 actors. The browser exported indexed sheets and editable voxel projects from both archives. Independent accuracy and native packaging remain separate.
- [ ] **1E · [Benchmarks and scoring](RECONSTRUCTION_REFERENCES.md#1e--independent-comparisons)**. Test known geometry and reserved camera angles. Compare available matched Doom and Duke references locally. Track missing pairs as blocked in [2D](GAME_TEST_MATRIX.md#existing-queue). Reuse the scoring engine in Auto Solve.
- [ ] **1F · [Sources, profiles, recipes and variants](VARIANTS.md#1f--reconstruction-library)**. Keep multiple results from one source. Reopen a recipe, create an independent variant and preserve the edited original. Design object ownership with 2A here.
- [ ] **1G · [Auto Solve](VARIANTS.md#1g--auto-solve)**. Run bounded searches in the background, compare distinct winners and retain one or many candidates.
- [ ] **2A · [Scene hierarchy and ownership](VARIANTS.md#2a--scene-ownership)**. Define groups, shared and independent geometry, transforms, pivots and named anchors before changing storage.
- [ ] **2B · [Sparse voxel storage and a 512³ default](SPARSE_WORKSPACE.md)**. Verify object-local storage, tools, Four views, file compatibility, native PNG guides, framing and sprite export.
- [ ] **2C · [Non-destructive assembly](VARIANTS.md#2c--assembly-and-editing)**. Add Outliner operations, visibility, locking, **Duplicate**, **Linked Duplicate**, **Make Independent** and safe regeneration. Pass the [single-sprite tree exercise](VARIANTS.md#acceptance--one-tree-from-one-billboard).
- [ ] **2D · [Expanded game testing](GAME_TEST_MATRIX.md)**. Rerun baselines and exercise available titles. Record import, reconstruction and native export evidence separately. List [blocked inputs](GAME_TEST_MATRIX.md#what-counts-as-evidence) for later testing without delaying the atlas.
- [ ] **3 · UX atlas**. After the 512³ checks, assembly exercise and 2D review, map each task to its windows, commands, input methods and saved state. Compare workflows with Blender, Maya, other Autodesk tools, Photoshop and voxel editors. Record missing controls, duplicate paths and confusing boundaries, including [review findings](DESIGN_REVIEW.md#findings-and-resolutions) and game test gaps.

## After the UX atlas

- [ ] **4 · Unified transformation and deformation tools**. Review shear alongside move, rotate, scale, mirror and extrude. Test integer displacement along a chosen axis relative to a pivot or anchor, snapping, collisions, preview, cancel and one-step undo. Evaluate taper and bend during the atlas.

## M0 — audit and feasibility
- [x] Confirmed the exact v1 revision, clean source and local branch. Established the [v1 regression baseline](../V1_AUDIT.md).
- [x] Verified Froxel source and MIT notice, traced [kernel dependencies](../FROXEL_MODULES.md) and documented the [experiment](../FROXEL_SPIKE.md).
- [x] Downloaded both public games and verified their published SHA-256 digests.
- [x] Compared 60 native Froxel results with both host Rust and browser WASM. Recorded [dependencies, notices and decision](../FROXEL_SPIKE.md). The scope is registered row masks and integer palette slots.
- [x] Audited [source and art](../PROVENANCE.md), defined the [frame contract](../GATE_0.md) and exercised both packaging paths. Native game checks are tracked separately.
- [x] Tested standalone and static browser output. Recorded the [feature matrix and static layout](../GATE_0.md#feature-decisions-and-static-layout).

## M1 — first vertical slice (§7)

Gate 0 proved packaging using Beacon Courier. Carry reconstructed Kestrel from Gate 1 through Gates 2–5. Repeating native playback on the same edited Kestrel revision in both engines is required for [end-to-end acceptance](../SPRITEJANK_2_0_CODEX_HANDOFF.md#7-first-vertical-slice--acceptance-driven-plan).

- [x] Gate 0 — integration audit and independent playback
  - [x] Repeated the v1 baseline and completed the [architecture decision](../GATE_0.md).
  - [x] [Browser export](../../../prototypes/gate0/README.md) from one original asset. Both packages passed independent readback. Native Doom smoke passed.
  - [x] [Native FLARE 1.15 overlay playback](../../../prototypes/gate0/FLARE.md#playback-evidence). Eight movement headings and isolated main-hand removal passed.
- [x] Gate 1 — [Kestrel reconstruction and correction](../../../prototypes/gate1/README.md)
  - [x] Generated original 45-cell humanoid, three PNGs and separate evaluation volume. Verified mask and 3D scores independently.
  - [x] Corrected a shifted image, excluded a view, edited a mask and safely handled a zero intersection.
  - [x] Tested voxel addition, removal, paint, undo and redo with mouse and emulated touch. Verified offline launch and JSON output.
- [ ] **Gate 2** · Correct suggested parts and joints, bind a rigid rig, attach a hand socket and verify a short looping walk.
- [ ] **Gate 3** · Edit a stable cell through a posed render, verify persistence and undo, swap the head and equipment, recolour armour and compare layered output.
- [ ] **Gate 4** · Verify both projections, render passes, target heights of 64/128/256/512 px, rigged GLB, a portable editable archive round trip and the offline static demo.
- [ ] **Gate 5** · Run native Doom and FLARE playback from that same edited asset, skeleton and clip. Verify equipment switching, a JSON-only generic profile, the immutable frame contract and reproducible round trips.
- [ ] Complete the [§7 acceptance checklist](../SPRITEJANK_2_0_CODEX_HANDOFF.md#testacceptance-checklist). Identify missing and fallback frames and separate failed tests from blocked tests.

## M2 — public POC (§8.4)
- [ ] freedoom-character
- [ ] freedoom-item
- [ ] freedoom-fp-weapon
- [ ] freedoom-light-fixture
- [ ] flare-character
- [ ] flare-equipment
- [ ] flare-item
- [ ] flare-tree
- [ ] original-cross-engine

For each demo include redistributable raw sources, an editable project, appropriate rigs and clips or rigless data, export profiles, credits and notices, applicable output tests, reset and download. The 2C tree exercise checks object editing. The FLARE tree demo additionally requires a distributable scenery project, stable anchor, bounds and target output.

Check launch, reload, edit, undo, rendering and download from a fresh browser, including offline use after loading. Require the applicable strict Vanilla, ID24 and FLARE packages with no undisclosed fallback frames. Verify both open runtime paths and report commercial runtime results separately by edition. Check the static build works without a key, model or proprietary assets. See [public acceptance metrics](../SPRITEJANK_2_0_CODEX_HANDOFF.md#85-open-metric-measurable-regression-suite). Publication is a separate decision.

## After M1/M2 (per handoff)
- [ ] Extend the editor beyond the workspace and demo coverage. Complete posed projection editing, VOX interoperability and slice exports, reusable object and material libraries, advanced palette mapping and optional lighting controls.
- [ ] M3: more robust assisted motion reference fitting, conditioning manifest, investigate D2-classic with original-art fixtures.
- [ ] M4: optional approval-gated synthesis and enhanced export; browser playtest only if feasible/licensed.
- [ ] Preserve the [future 3D input pathway](../SPRITEJANK_2_0_CODEX_HANDOFF.md#future-3d-input--3d-to-3d-pathway) and raster-only assets. Revisit MCP after application testing and version review. Cinematic animation stays in Blender.

## Evidence log

| Date | Check or command | Source/runtime version | Result | Evidence or blocker |
|---|---|---|---|---|
| 2026-12-19 | Design package prepared | handoff revision 3 | PASS | Full handoff copied byte-for-byte; no implementation or runtime tests performed. |
| 2026-12-20 | Local clone, original status, independent branch and git fsck --full | SpriteJank 663075b | PASS | Original main clean, no remote in the new checkout. Removed macOS sidecars from new Git pack and refs directories to resolve false index errors. |
| 2026-12-20 | Isolated Python suite and production rebuild | Python 3.12.16, Vite 6.4.6, Node 26.14.0 | PASS | 14 passed. One personal-project test deliberately excluded. All static files reproduced. |
| 2026-12-20 | Synthetic CLI and browser archive round trips | Chromium 141.0.7390.37, Playwright 1.63.0 | PASS | Both Vanilla and ID24 test PWADs byte-identical within each path after full and compact reloads. Browser used no network after startup. |
| 2026-12-20 | Short IN strip and direction tests | v1 | FINDING | Five supplied poses can produce six entries with no fallback warning. Eight-direction naming differs between Python and JS. See the baseline for details. |
| 2026-12-20 | Compare source files against pinned Git objects | Froxel 0.8.0 dfefdb6 | PASS | 935 blobs verified, including all of src and tests. |
| 2026-12-20 | Initial offline Cargo metadata | Rust 1.100.1 | RESOLVED | First missing index entry was candle-core. Retrieved the registry metadata and 137 missing native packages in an isolated Cargo home. CLIP stayed disabled. |
| 2026-12-20 | Verify ZIP, parse IWAD, run unmodified DEMO1 headless | Freedoom 0.13.0, Chocolate Doom 3.1.1 | PASS | SHA-256 matched, 3,610 IWAD entries. Timed demo completed 2,664 ticks. Ordinary playback exited 0 after disabling the end screen. No actor replacement tested. |
| 2026-12-20 | Review [FLARE source and layer order](../FLARE_AUDIT.md) | Game and engine 1.15 | REVIEWED | Eight map directions and eight movement samples. Isometric screen headings mapped separately. |
| 2026-12-20 | Verify [Mac release](../FLARE_AUDIT.md) and inspect unmounted file catalog | FLARE 1.15 | PASS | All 613,645,376 bytes verified. Campaign settings and 722 campaign files present. |
| 2026-12-20 | Locked offline native build and silhouette tests | Froxel 0.8.0 dfefdb6, Rust 1.100.1 | PASS | 32 selected upstream tests passed. Headless MCP supplied [10 named](../../../prototypes/froxel-wasm/evidence/reference.json) and [50 seeded](../../../prototypes/froxel-wasm/evidence/sweep.json) results. |
| 2026-12-20 | Host comparison and release WASM build | wasm-bindgen 0.2.130, Vite 6.4.6 | PASS | Five unit tests, format and Clippy checks. All 60 cases matched. [Lab and reproduction steps](../../../prototypes/froxel-wasm/README.md). |
| 2026-12-20 | [Offline worker and standalone file](../../../prototypes/froxel-wasm/evidence/browser.json) | Apple M2, Chromium 141.0.7390.37 | PASS | 60 exact matches. 30 warm repeats per named case, no further network requests. Standalone HTML started offline and passed all ten interactive cases. Only the worker reconstruction subset was tested. |
| 2026-12-20 | Repeat v1 regression suite, static rebuild and Chromium reloads | v1 663075b | PASS | 14 passed, one personal-project test deselected. Identical tracked build. Both archive reloads reproduced both engine hashes. |
| 2026-12-20 | [Provenance inventory](../PROVENANCE.md) | v1, Freedoom 0.13.0, FLARE 1.15, Froxel 0.8.0 | REVIEWED | 43 file hashes plus palette extraction verified. Legacy branding and notice questions recorded. |
| 2026-12-20 | [Frame contract suite](../../../prototypes/gate0/qa/contract.test.js) | Node 26.14.0 | PASS | 13 tests. Frozen manifest, 384 pass hashes, independent buffers, no adapter imports in core, strict errors, recolour and regeneration. |
| 2026-12-20 | [Beacon Courier offline export](../../../prototypes/gate0/evidence/browser.json) | Chromium 141.0.7390.37 | PASS | Static subpath and portable file produced identical ZIPs. No further network requests. |
| 2026-12-20 | [Browser archive readback](../../../prototypes/gate0/evidence/readback.json) | Chocolate Doom 3.1.1 and FLARE 1.15 formats | PASS | 48 unique SKEL patches. All 64 FLARE composites exact. Stock Doom states and 208 held FLARE poses disclosed. |
| 2026-12-20 | Native MAP01 with browser PWAD | Chocolate Doom 3.1.1, Freedoom Phase 2 | PASS | Demo played 60 tics, exit 0. Confirmed actor turned and moved. Attack uses stock art. |
| 2026-12-20 | Native Empyrean overlay | FLARE 1.15 macOS | PASS | Accepted GPL v3 with authorization. Ran a temporary copy with local SDL frameworks. Corrected 45° rotation and verified all eight directions and equipment switching in Arrival. |
| 2026-12-20 | [Native equipment comparison](../../../prototypes/gate0/evidence/flare-runtime.json) | FLARE 1.15 SDL software renderer | PASS | Stock, equipped, dagger removed and restored. All 2,666 body pixels matched. Only 238 beacon pixels changed within the actor tile. No new errors relative to stock. |
| 2026-12-20 | [Kestrel model tests](../../../prototypes/gate1/qa/model.test.js) | Node 26 | PASS | Eleven tests cover the fixture, registration, intersection, scoring, corrections, conflicts and history. |
| 2026-12-20 | [Gate 1 reconstruction](../../../prototypes/gate1/evidence/browser.json) | WASM, Chromium 141 | PASS | 8,321 assigned colours verified. All 1,615 mask pixels matched. 84.20% volume IoU. Correcting the 3 px shift restored the exact cell hash. Static and portable results matched. |
| 2026-12-20 | [Gate 1 editing](../../../prototypes/gate1/evidence/viewport.json) | Mouse and emulated touch | PASS | Picked the same voxel in both layouts. Add, paint, erase, history, orbit, zoom and camera reset verified. No physical device test. |
