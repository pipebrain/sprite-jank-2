# SpriteJank 2.0 — Codex design and implementation handoff

**Date:** 2026-12-19. Revision: SpriteStack-inspired editing/rendering suite and Blender animation boundary.  
**Status:** Design handoff. No code changes, upstream fork, publication, dependency installation, or paid synthesis authorized by this document alone.  
**Repository:** <https://github.com/pipebrain/SpriteJank>  
**Primary upstream candidate:** <https://github.com/theromis/Froxel>  
**Functional benchmark (not code dependency):** <https://spritestack.io/>  
**Audience:** Codex acting as the implementation partner. Read the whole document before changing files.

## 0. Executive brief

### Locked product definition

> **SpriteJank — a local-first, engine-independent game asset authoring suite that converts inconsistent 2D artwork into reusable, editable, animatable 3D assets, ready for 3D export or rendering into game-ready sprites.**

**Tagline: Create once. Edit once. Animate everywhere.**

SpriteJank is pivoting from an AI sprite-strip processor and Doom WAD compiler to a **browser-based, engine-independent modular asset factory** for 2D sprite games and 3D exports. For reconstructed or voxel-authored 3D assets, an editable, canonical voxel asset with optional skeleton, attachments and animation is the geometric source of truth. Conventional 2D-only assets may also coexist; never require voxelization or invent 3D identity for artwork with no geometric counterpart. Assemble parts, paint, pose, animate, render at arbitrary angles/resolutions, export as rigged or unrigged 3D geometry, and optionally condition image/video synthesis.

The main experiment is not AI art quality. It is whether inconsistent raster artwork can be made usable by an artist through deterministic reconstruction, assisted rigging and persistent edits. An edit made in a single rendered sprite pose should refer back to the canonical model rather than requiring the artist or AI to change every frame independently. **One asset, one source of truth; change it once, regenerate everything.**

Do not build a general-purpose game engine, map/level or terrain editor, general-purpose DCC app, full mesh sculptor, physics simulator, complex shader/cloth system, photoreal renderer, or new image-generation model. SpriteJank authors assets that populate maps, not maps. Blender and other external editors remain useful optional downstream tools. Preserve the v1 browser and CLI work (sprite-strip alignment, palettes, dual Vanilla/ID24 WAD exporters, portable save/load). Adapt Froxel's computational code, not its entire native app. Use SpriteStack as an independently implemented functional benchmark for efficient voxel editing and retro sprite rendering, not a UI clone or an animation-production suite. Blender is the preferred external tool for complex scene animation. See §4, SpriteStack-inspired editing and rendering suite.

**The architectural forcing function:** support two materially different game families from the outset: Doom II-compatible **Freedoom Phase 2** (world sprites and first-person graphics) and **FLARE** (elevated/isometric, equipment-layered ARPG sprites). The first vertical slice must exercise both adapters against the same original character, not merely contain a promise to add the second one. Diablo II classic is a subsequent commercial compatibility target, not a requirement to run the public demo.

A static GitHub Pages deployment must be useful on first visit with ready-to-edit, pre-rigged where appropriate, redistributable demonstrations plus raw inputs. No mandatory generator, API key, signup, cloud service, native program, Blender installation or proprietary game data. The nine bundled projects defined in §8.4 are the public POC acceptance suite. The first slice is smaller and precedes completion of that suite.

## 1. Decision register

### Locked / user-directed

- Web application only for the product workflow; local-first, browser-portable; expose the relevant editing tools for corrections. No mandatory native editor or daemon. Deliver a GitHub Pages-ready static app, with the actual publishing step subject to user authorization.
- Support AI-prompted or artist-authored 2D input -> editable voxel 3D -> 2D and 3D export. Static assets must not require a humanoid rig.
- Artist-assisted repair must handle imperfect AI/raster inputs. Inconsistency is expected, not a reason to discard the workflow.
- Canonical model, parts, materials and skeletal motion make supported single-frame edits persist across angles/frames. Modular body/limb/head/armour/accessory replacement, recolour by material, reusable skeletons and clips, detachable equipment and reusable item geometry.
- Author characters, equipment, viewmodels, items, static environmental scenery and animated/mechanical/destructible/interactive props. World objects require configurable ground/origin/placement anchors, bounds, optional collision proxy and visual animation/state metadata. No world/map/level authoring or gameplay simulation; the adapter exports only target-supported metadata.
- Arbitrary validated rig hierarchies (humanoid is only the M1 template; quadruped, multi-limb, mechanical, single-joint and rigless assets must be representable). State/snapshot and frame animation can run without bones. Generic clip/state/event model and reusable local parts/material/clip library with compatibility metadata. Full template libraries and editors are staged after the first slice.
- Separate geometry, material ramps/appearance and scoped raster overrides. Separate base colour from baked lighting and optional emissive/shadow/normal/depth passes. Geometry does not guarantee consistency of unbound generated texture details.
- Product supports 2D -> 3D -> 2D plus portable 3D export; design for later 3D -> 2D voxelized import and 3D -> 3D modular assembly. Do not silently discard arbitrary source meshes or claim lossless Blender reimport. Make 2D-only assets/effects representable without forcing a voxel conversion; projectile/effect import, richer effects/decal workflows are staged, not first-slice gates.
- Assisted skeleton workspace using existing sprite sheets as references. Human correction and manual override are mandatory; a trained model is not.
- Keyframed silhouette/depth/part and landmark conditioning for image/video synth to reduce drift. Synth is optional input/appearance assistance, not the animation engine. Require scoped explicit approval for paid generation.
- Blender-compatible export from browser, including rig/animation for character assets; not a mandatory external step. Retain assisted rigging, simple asset-level keyframe editing, compatible clip import/export, playback/scrubbing and pose sampling. Delegate sophisticated character motion authoring and scene animation to Blender; do not recreate SpriteStack's custom animation system or a DCC timeline.
- SpriteStack is a functional benchmark for the artist-facing voxel editor, asset assembly, palette/material workflow, retro renderer and sprite/slice/VOX outputs. Build independent functionality with SpriteJank's own interface and licensed reusable code; do not copy proprietary source, artwork, visual layout or branding.
- Adopt synchronized slice, surface and projection editing as complementary canonical-edit modes; scoped raster-only corrections remain separate. Independent object palettes, material mapping, library, configurable cameras and rendering recipes must remain engine-independent. Prioritize basic features required by the existing cross-engine slice; fuller tool parity is staged, not a condition of M1.
- Existing two Doom release targets retained: **Vanilla DOS Doom II (original v1.666/v1.9 family)** and **commercial DOOM + DOOM II (KEX/ID24)**. Do not confuse those with the original Doom I and Doom II content sets. Default public development data **Freedoom Phase 2** and strict legacy test engine **Chocolate Doom**.
- **FLARE: Empyrean Campaign + FLARE engine** is the independent second public target. Doom and FLARE are coequal adapter consumers of one engine-independent model/renderer. FLARE is not a Doom II-compatible game. Neither target owns core naming, camera, palette, frame, rig or layer assumptions.
- Versioned JSON render/export profiles with separate format packaging adapters. A compatible new profile using an established adapter must not need any core changes; a new binary format may need a new isolated adapter. Automated cross-engine tests enforce the boundary.
- **Diablo II (legacy/classic)** is a desired commercial compatibility target after public open-data gates; investigate DCC/DC6/COF conventions and tool reuse. Use privately supplied lawful game data for actual runtime validation, not redistributed Blizzard content. Do not equate Diablo II Resurrected assets/formats with classic.
- Public POC bundles nine instantly usable editable demo projects: Freedoom character, pickup item, first-person weapon, environmental light fixture; FLARE character, equipment set, inventory/world item, environmental tree; original cross-engine modular character. Include raw/unprocessed inputs, prepared projects, licenses/credits, and reset/download. Per-demo rig is appropriate to asset class.
- Public examples use only original material and explicitly redistributable licensed art. Keep code, artwork and game data licenses separate. Do not replicate copyrighted commercial characters, textures or levels or distribute retail IWAD/MPQ assets. No paid generation, publishing, or repo modifications are authorized by this handoff alone.

### Recommended implementation defaults (not further locked decisions)

- Retain current React/TypeScript/Vite/Dockview stack; use existing browser logic wherever suitable. Prefer TS for UI, data orchestration and simple logic; extract portable Rust Froxel algorithms into small WASM core where feasible.
- Rigid part-to-bone bindings to start, not weighted skinning. Animate local voxel objects with fractional transforms, leave canonical integer grids untouched. Part hierarchies can also represent mechanical joints.
- First slice: original procedural humanoid fixture, calibrated orthographic inputs, simple humanoid template rig and tiny looping clip, neck plus one equipment socket, two projections and two target adapters. No reconstruction from undocumented isometric perspective in first slice.
- Suggested output presets 64/128/256/512 px target height (not actual engine limits and not claims about original game sprite heights); arbitrary bounded resolutions; separate from voxel lattice resolution and world units.
- Expose generic PNG/atlas/metadata + GLB exports; enhanced Doom/UZDoom later. Optional test of 16 directions or other angles should use configurable rendering rather than engine-specific branches.
- Portable versioned editable project archive(s) with migrations; keep reading v1 projects. Exact schema and adapters decided after audit.
- MCP/agent operability desirable; browser command APIs and reproducible tests take priority. No Froxel native MCP process dependency in production.

### Not yet decided / explicitly excluded from first slice

- Exact lattice limits, visual style, camera/lighting control UX, motion retargeting UX, schema extension, face vs cell colour, optional skinning, synthesis provider, and full browser-playable engine embedding. Native engines may be used for independent developer QA without becoming user dependencies.
- Full Blender round-trip/reimport of arbitrary meshes; native .blend writing is not promised. GLB is the portable initial handoff. Exact mesh import/voxelization semantics, effect/decal workflows, non-humanoid template UX, lighting controls, collision proxy formats and extended state editors are to be designed/tested in later milestones. No tileset or map editor commitment.
- Full production Diablo II exporter or every late-era FPS profile, true-palette runtime high-resolution support, all nine polished demo projects in the very first slice. These follow the cross-engine core gate. Do not claim native sprite dimensions, angle counts, or permissions for commercial games without inspecting actual target data.
- Automatic recovery of arbitrary 3D geometry, occluded details, a skeleton or exact motion from arbitrary 2D sheets: underdetermined. Present confidence, artist controls and validation, not magical one-click guarantees.

## 2. Existing SpriteJank v1 baseline — preserve and verify

Source verified at [663075b5193ee3f03c98ee205264377823c56b1e](https://github.com/pipebrain/SpriteJank/commit/663075b5193ee3f03c98ee205264377823c56b1e); verify the actual working branch, uncommitted changes, and project instructions before touching it. At this revision:

- Python 3.12+ / uv CLI and local FastAPI studio. Entry point is `sprite_gen.cli:main`.
- Browser React 19/TypeScript Vite SPA using Dockview, with client-side processing/export and IndexedDB persistence per README. Check actual web code: do not assume Python can be imported by the browser.
- `src/sprite_gen/project.py`: sheet filenames, configuration, slicing, palette processing, manifests, fallback handling, project import/export, build orchestration.
- `src/sprite_gen/wad.py`: classic binary patch encoding, WAD directories, DeHackEd, GAMECONF, UMAPINFO and test-map generation.
- `src/sprite_gen/slicer.py`, `palette.py`: existing image cleanup, alignment, quantization.
- `src/sprite_gen/generator.py`, `prompts.py`: optional online synthesis. Preserve only as an optional input workflow.
- `web/`: inspect existing TypeScript equivalents before creating new exporters. Preserve them and regression-test against Python where possible.

Existing commands, documented and source-verified; these are reference examples, not permission to spend or modify a project:

```sh
uv run spritejank build --project mymonster --engine id24 --slot CUSTOM --prefix MYEN
uv run spritejank build --project mymonster --engine vanilla --slot SKEL
uv run spritejank save --project mymonster --out mymonster.spritejank.zip
uv run spritejank save --project mymonster --no-sheets --out mymonster-compact.spritejank.zip
uv run spritejank load mymonster.spritejank.zip --slug mymonster-restored
# Only after explicit paid-generation approval:
# uv run spritejank generate --project mymonster --strips B C D E F G H IN
```

Earlier local test of the Python module entry point verified dual-target structural builds, 46 real lumps for complete synthetic input, detection of missing frames and corrupt WAD, full/compact save and fresh-slug round trips. **No in-engine playback or paid image generation was tested.** The previous portable skill package can serve as a CLI regression reference, not as the new architecture.

Critical v1 details:
- A–H are five-view strips for rotations 1, 2/8, 3/7, 4/6, 5; IN stores six rotation-zero death/pain frames I–N. The current compiled sprite list uses 46 lumps when using paired/mirrored views.
- Existing builds can silently fill missing B–H/I–N frames with A equivalents; 46 emitted lumps alone is not proof of 46 authored lumps. Count real and fallback frames separately.
- Archive load into an existing ZIP project slug deletes/replaces the project; protect existing projects, never reuse that behavior without explicit confirmation.
- Existing ID24 CUSTOM builds are additive; Vanilla companion uses a stock slot (SKEL default); actual target engine behavior requires runtime testing.
- Current mirrored angles can make asymmetric parts, side-specific weapons or colours incorrect. Eight real directional angles must be an explicit export option. For arbitrary asymmetry, add/test eight independent rotation lumps per directional frame; do not confuse a future 70-lump layout (8 x 8 + 6) with the v1 46-lump mirror layout. Verify target constraints and DeHackEd states before extending.
- Audit the provenance/license of any bundled palettes or sample art before distribution. Use permissible palette data; allow the authorized user's target IWAD palette where needed. Do not assume separate profiles have identical palette bytes.

## 3. Froxel: what to reuse and what to build ourselves

### Verified upstream reference

[Commit dfefdb6490011fe324f4585aac5e7e176ee4b982](https://github.com/theromis/Froxel/commit/dfefdb6490011fe324f4585aac5e7e176ee4b982), fetched 2026-12-18. Its Cargo manifest identifies version 0.8.0. Its LICENSE is MIT. Upstream's documentation describes native Rust/egui/wgpu application, CLI/headless MCP, VOX documents, rigid object binding, animation and sprite/GLB exports. We fetched the manifest, license, main/lib modules, MCP and sprite documentation, but did **not** compile it or prove a WASM port.

Source/docs at this exact revision:
- [MCP operations and algorithms](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/docs/mcp.md)
- [Sprite Studio/export](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/docs/sprites.md)
- [Cargo manifest](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/Cargo.toml)
- [Native entry point/module map](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/src/main.rs)
- [MIT license](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/LICENSE)
- [Existing upstream agent skill](https://github.com/theromis/Froxel/tree/dfefdb6490011fe324f4585aac5e7e176ee4b982/skills/froxel)
- [Reference reconstruction workflow](https://github.com/theromis/Froxel/blob/dfefdb6490011fe324f4585aac5e7e176ee4b982/docs/hand-sculpting.md)

The documented functions below are **operation names to audit and adapt**, not assumed Rust crate APIs or ready-made JS imports. Verify precise source location, inputs, outputs, file/network access, dependencies, and license notices on the pinned ref.

| Domain | Existing Froxel operations to evaluate for reuse | What SpriteJank must add or integrate |
|---|---|---|
| Reference preparation | `measure_sheet`, `pixelate_views`, `compare_silhouette` | Import/split arbitrary sheets, camera/scale/baseline alignment, masks, confidence, manual repairs and per-view provenance. |
| Reconstruction | `carve_from_views`, `fit_to_views`, `optimize_to_views` | Browser input adapters, artist-directed conflict handling, preservation of original reference layers, optional depth and semantic part masks. Initial implementation uses cardinal views. |
| Colour | `paint_from_views`, `project_paint`, palette operations, `set_voxels` | Stable voxel IDs, material ramp mapping, selection of pixel-to-source cells across posed views. Project paint by itself is not a proof of exact animated voxel identity. |
| Part assembly | `split_object`, **`split_parts`**, object transforms, parent/group operations | Part library, compatible attachment/socket transforms, interchangeable geometry with stable IDs; preserve original reconstruction while partitioning. |
| Rig | `add_bone`, `set_bone`, `place_joints`, `bind_object`, `list_bones`, `set_pose` | Assisted multi-view landmark UI, humanoid templates, joint limits, visibility/depth uncertainty, explicit artist confirmation. |
| Animation | `add_clip`, `set_clip_keys`, `pose_at_clip`, `solve_ik`, `walk_cycle`, `retarget_clip` | Minimal asset-level clip/pose UI and sampler, reference sprite/video alignment, per-frame landmark fit, confidence/constraints, immutable rest geometry and transferable clip format. No specialized easing/automation/scene-animation system. |
| 2D raster | `preview`, `export_sprites`, `export_sprite_animation` | Fixed projection spec, depth/ID/material pass with same raster and camera, correct sprite pivots, strict engine adapters, deterministic conditioning ZIP. |
| 3D | `export_mesh`, `import_mesh`, VOX I/O | Browser-side GLB with rigid rig, skin joints, inverse bind matrices, animation, colour space and transform validation. Ensure reimport doesn't destroy canonical project metadata. |
| Control | Froxel command/MCP vocabulary, scripting, undo | Web command dispatcher, transaction/undo, serialized versioned commands, worker execution; optional agent transport later. |

Further source pointers from the verified entrypoint: audit `src/ops.rs` (or corresponding module directory), `src/sheet.rs`, `src/silhouette.rs`, `src/rig.rs`, `src/sprites.rs`, `src/preview.rs`, `src/export.rs`, `src/mesh.rs`, `src/state.rs`, `src/mcp.rs`, `src/cli.rs` and associated tests. These names are module entry points from main.rs, not independently audited function files. Follow imports before extracting. Froxel's lib.rs includes the main binary for Android; **there is not a verified drop-in reconstruction/rig npm package or browser-safe core crate.**

Useful verified details:
- `carve_from_views` works on 2–6 named axis-aligned views. Uses intersection of silhouettes (visual hull), optionally depth constraints. Prioritize front/side/top and use opposite views to disambiguate. Diagonal 45° Doom images are not interchangeable with cardinal inputs; supporting arbitrary cameras is a later explicit solver extension.
- `fit_to_views` and `optimize_to_views` use deterministic CPU procedures; upstream optional CLIP feature is not required. Do not introduce CLIP or neural denoising for first slice; high-resolution optimization cost must be measured.
- `split_parts` uses multi-source geodesic assignments through occupied cells (optional Euclidean fallback, cutting planes and seeds). It can bind named part objects to matching bones. `place_joints` can infer pivots from overlap/contact/nearest surfaces. This saves us from having to invent automatic part assignment and initial joint placement.
- The rig is one bone per object (rigid), so upper/lower arm etc. should be separate objects. Froxel pose controls retain local cell grids. Use the actual upstream coordinate conventions and verify adapter transforms.
- `solve_ik` and clip retargeting exist; an artist's 2D landmark correspondence and reference-fitting UI are new work. Validate unreachable IK, enforce length limits where requested, surface residuals rather than claiming a solved pose.
- Sprite Studio supports 2/4/8/16 directions, fixed orthographic scale/pivot, configurable size and rows for pose/clip, optional PNG metadata and no-AA output. Its standard RPG pitch is elevated; configure Doom-style horizontal/elevation-appropriate camera, don't blindly use RPG defaults.
- Its image projection repaint modifies surface colours, not cell occupancy. We need a picking buffer for exact persistent edits, plus separate geometry-edit semantics and posed transforms.
- Upstream GLB export is useful but needs end-to-end glTF verification. Do not treat generic VOX export as interoperable animation data; Froxel-specific rig/clip chunks may be ignored by other VOX tools.

### WASM feasibility spike (before big architectural changes)

1. Record pinned upstream and notices; inspect license of vendored/transitive dependencies.
2. Use upstream CLI/MCP locally as **development oracle only**, with small original fixtures. Capture input -> output occupancy, colour, parts, joints, clip, PNG metadata, and stable metrics. Do not make a native server an application requirement.
3. Trace operation call graph. Identify pure algorithmic kernels and separate them from native window/file dialog, process, socket, GPU, OS and state/UI coupling. Inspect build flags and dependencies.
4. Attempt small browser-target Rust crate with explicit serializable/memory-buffer API; test `wasm32-unknown-unknown`, wasm-bindgen worker/browser execution, and memory. Do not try porting native egui/eframe windowing as the first milestone.
5. If extracting a particular kernel is expensive, explicitly report why, then evaluate a documented MIT-compatible small TypeScript implementation of that algorithm against the native oracle. Reuse code where advantageous, preserve attribution. Do not bypass the browser-only constraint with a local daemon.
6. Produce a dependency matrix (kernel, source path, applicable license, WASM readiness, changes, tests, chosen approach). Pin validated versions. Only then implement the smallest slice.

No claims of successful WASM build have been made in this handoff.

## 4. Product architecture: separate geometry, motion, appearance, output

```mermaid
flowchart TD
  A[Artist or AI raster references] --> B[Reference preparation and alignment]
  B --> C[Deterministic voxel reconstruction]
  C --> D[Canonical character / parts / materials]
  D --> E[Assisted skeletal rig and reusable clips]
  E --> F[Pose and render from each camera]
  F --> G[RGBA + depth + ID + normal + silhouette]
  G --> H[Deterministic sprite export]
  G --> I[Optional conditioned image or video synthesis]
  I --> J[Inspect and repair appearance]
  J --> H
  G --> K[2D paint / pick canonical cell]
  K --> D
  E --> L[Rigged GLB export]
  H --> Q[Validated frame and layer manifest]
  Q --> M[Vanilla and ID24 WAD adapters]
  Q --> P[FLARE PNG and data adapter]
  Q --> X[Future legacy Diablo II adapter]
  M --> N[Freedoom Phase 2 playtest]
  P --> R[FLARE playtest]
```

- Geometry authority: sparse/discrete occupied cells in part-local bind/rest space, supporting static world/inventory items, character rigs and mechanical/equipment rigs without a mandatory humanoid skeleton. Part identity and material group survive re-rendering. Include nondestructive original references.
- Motion authority: skeleton hierarchy, bind pose, attachments, clips/keyframes and per-instance transforms. Rig data separate from character geometry; compatible clips reusable.
- Appearance: canonical palette/materials and optional per-face or per-frame raster correction/synth layers; never silently overwrite geometry from a generated image. Pose-specific art fixes remain scoped unless artist promotes them.
- Derived outputs: rendered sprites, render metadata, conditioning images, GLB and game packages. Rebuildable; never the only saved representation.

### Proposed data contract (design, not an established schema)

Use versioned schemas with stable IDs, deterministic ordering and explicit coordinate convention: right-handed, Z-up, canonical facing -Y (Froxel convention); use a documented conversion to glTF Y-up and output image top-left. Units are voxels at rest, seconds or rational/tick time for animation, pixels for output. Store projection transforms, frame origin, and pivot explicitly. Do not infer alignment from each crop independently.

```json
{
  "schemaVersion": 1,
  "coordinateSystem": "RH_Z_UP_FRONT_NEG_Y",
  "parts": [
    {
      "id": "part-head-01",
      "name": "head",
      "boneId": "head",
      "cells": [
        {"id": "cell-000001", "xyz": [0, 0, 0], "materialId": "visor", "paletteIndex": 3}
      ]
    }
  ],
  "materials": [{"id": "visor", "ramp": ["#233849", "#48728c", "#80a5b5"]}],
  "skeleton": {"bones": [{"id": "head", "parent": "neck", "pivot": [0, 0, 24]}]},
  "sockets": [{"id": "grip-r", "boneId": "hand-r", "localTransform": "explicit TRS"}],
  "clips": [],
  "references": [],
  "renderProfiles": []
}
```

Illustrative only: actual skeleton must include parents, validate graph cycles, unique identities, range and units, and use numeric transform fields. Store compact arrays/binary chunks for larger assets; do not require a verbose JSON object per cell in production. Stable cell identity may be a generated ID or a stable part ID + immutable rest coordinate for unchanged cells; splitting/moving/reallocating must maintain explicit remap or invalidate stale picking buffers. Never use an index into transient render mesh as the source ID. Persist project revision/hash with each cached render.

### Browser UI

Reuse existing Dockview layout and file-save mechanisms where viable:
- **Import/Reconstruct:** image sheet crop/angle labels, consistent dimensions and pivot/alignment, silhouette mask editor, transparent background/keying, per-view visibility and discrepancy overlays, 3D viewport. Accept incomplete/inconsistent input and show conflicts; artist can choose priority views and relax constraints rather than forcing an empty hull.
- **Assemble:** parts tree, select/paint/add/delete, material groups and independent object palettes, library, swap head/limbs/equipment, socket transforms. Object selection, duplication, grouping and transformations operate on canonical data; temporary preview transforms never become geometry by accident.
- **Rig:** synchronized front/side (optionally top/other), 3D rig, hierarchy, colour-coded cell assignment. Template/assisted/manual modes. In compatible front/side ortho, paired landmarks give width/depth/height; visibility/scale disagreement is a residual, not certainty. Seed a `split_parts` or manual operation, inspect suggested joint pivots, allow explicit override.
- **Pose & Clips:** rest/bind pose separate from a minimal clip timeline; FK/IK corrections, pose constraints, reusable clips, basic keyframes, playback/scrubbing and import/export where supported; reference images/video frames, landmarks, reprojection overlays. No need to automatically infer dense animation from AI video for slice 1. This is an asset-pose and frame-sampling workspace, not a scene animator. Advanced motion and scene animation belong in Blender.
- **Paint / Sculpt:** synchronized layer/slice, 3D surface and rendered projection views. Click a rendered pixel, map to canonical cell or discrete set, highlight corresponding visible pixels in other views/poses, recolour globally or material ramp. Allow explicit slice/depth or face selection for geometry additions. An optional frame-local appearance edit must be explicitly scoped. See §5 and the tool contract below.
- **Playtest/Export:** select JSON target profiles, preview camera/angles/animation/layer sets, validation report and built artifacts. Browser runtime embedding is optional after licensing/technical audit; external game runtime validation is developer QA, not a user-facing dependency.
- **Demo gallery / start:** ready-to-go project cards, prepared rigged or static examples, raw import references, attribution/license information, clone/reset (never mutate bundled originals), and editable project download. No signup or generator prompt gate. Load only needed assets and expose loading errors. The open demo works from the first visit even with generation disabled.
- **Asset class / camera presets:** author static items and scenery, character or mechanical/state animation, elevated orthographic, horizontal orthographic and camera-relative first-person framing. Use an explicitly shared source asset ID for world pickup, inventory thumbnail and equipped/first-person weapon outputs; separate render/clip recipes, not duplicated geometry.

Keep user-facing UI approachable: artists need not know reconstruction math. Expose full relevant editing operations through panes/context menus without requiring a desktop application. Preserve undo/redo; worker cancellation/rollback prevents half-edits. If context loss, asset load failure or unsupported WASM, display a clear diagnostic. No hidden upload to a backend.

### SpriteStack-inspired editing and rendering suite (locked functional benchmark; staged delivery)

References: [SpriteStack product overview](https://spritestack.io/), [2021 development roadmap](https://spritestack.io/upcoming), [manual](https://spritestack.io/manual/), [Steam listing](https://store.steampowered.com/app/1106180/SpriteStack/), [Patreon](https://www.patreon.com/cw/spritestack), and [browser studio endpoint](https://spritestack.io/studio/). The published descriptions show the original slice-based voxel editor, retro sprite and VOX exports and experimental keyframes. The later roadmap describes object palettes, material assignment, compositing/render passes, library and more ambitious animation/effects. This is documentation-based benchmarking, not a verified inventory of features present in the installed or alpha build. Neither a reusable source license nor live browser-studio behavior has been established. Do not assume that promised features shipped.

**Implementation rule:** study publicly documented functionality and independently build our own artist workflow with Froxel's suitably licensed kernels, existing SpriteJank code and other compatible libraries. SpriteStack is not a dependency, a source-code extraction target, a pixel-perfect UI reference, a license grant or a requirement to support its proprietary project files. Keep original UI, terminology, branding and assets. MagicaVoxel is a workflow/interoperability reference; Blender is the advanced external DCC, not a mandatory dependency. Audit source/format/library licenses before incorporating code.

#### Feature and priority matrix

Priority labels describe the intended mature authoring suite, not new requirements for the unchanged M1 vertical slice. M1 implements only the subset already specified in Gates 1–5. Build remaining essential editor functions incrementally after M1, prioritizing the nine public demo workflows in M2; do not hold that public POC hostage to broad feature parity. High/nice-to-have features may follow the public POC. Record actual support in a capability matrix, not a speculative checklist of completed features.

| Capability | Intended priority | SpriteJank contract |
|---|---|---|
| Layer-by-layer voxel editing | Essential | Select plane and slice in any cardinal axis; create, delete and recolour cells on that plane with explicit depth and part selection. |
| Synchronized 2D and 3D viewports | Essential | One canonical project revision; linked selection across slice, surface, posed projection and reference views, with undo/redo. |
| Voxel paint, sculpt and erase | Essential | Direct geometry and colour operations, no mesh sculpting requirement; scoped markers and explicit add/remove vs appearance changes. |
| Object selection, duplication and transformation | Essential | Parts tree, selection, copy/make unique, group, translate/rotate/scale instances/parts; preserve bind and socket transforms and ID references. If a transform requires lattice resampling, expose the loss and treat it as an explicit transaction. |
| Independent object palettes | Essential | Palette scoped to object/part or shared library; preserve palette identity and transparent-state policy before target quantization. |
| Palette-index recolouring | Essential | Pick palette slot or material/shade ramp from a cell/frame; edit once and propagate all applicable views, instances and clips. No cross-palette index collision. |
| Material assignment and transparency | Essential | Base colour, semantic material, opacity and explicit render policy, with optional emissive/shadow separation. Do not erase occupancy merely because an appearance is transparent. |
| Modular asset library | Essential | Reusable geometry/components, material ramps, rig templates, compatible clips and attachments with version/provenance. |
| MagicaVoxel-compatible VOX import/export | Essential | Audit public format and licensed codecs; preserve supported geometry and palette data, validate coordinate transforms, dimensions, scene graph support and unsupported chunks. VOX is not automatically a complete rig/animation interchange format. |
| Low-poly model import | High | Future audited 3D import and deterministic voxelization where appropriate, preserving the original source and reporting loss. Do not make a mesh authoring workflow mandatory. |
| Conventional 2D sprite import | High | Import conventional sprite strips/references and raster-only assets without fabricating 3D geometry or forcing a rig. Retain v1 image workflows. |
| Configurable orthographic rendering | Essential | Horizontal, elevated and camera-relative recipes, arbitrary bounded direction lists, scale/pivot/crop; separate from canonical lattice and target adapter. |
| Pixel-art rendering controls | High | Configurable pixel resolution, discrete palette quantization, optional dither, AA policy, edge/outline style as appropriate; save settings in a reproducible render recipe. These are proposed controls, not claims about the exact SpriteStack UI. |
| Ambient occlusion and baked lighting | High | Compact lighting/shading controls for useful sprite output; optional, deterministic in supported configuration, non-destructive, never replace canonical base colour. |
| Colour, normal, depth and silhouette passes | High (core pick/silhouette/depth already M1) | Shared projection/pose/viewport; output appropriate raw pass formats and metadata, preserve ID/material passes. Passes used for engine targets and optional image/video conditioning. |
| Configurable sprite-sheet generation | Essential | Ordered views, sampled frames, rows/columns/layout, transparent padding, anchor metadata and target-profile output; existing two-engine contract applies. |
| Individual voxel slice export | High | Explicit axis, ordered slice index, lattice origin/spacing, dimensions, palette/alpha and deterministic PNG manifest. Distinguish local rest slices from a posed raster or screen-space sprite sheet; optional independently documented layered-stack convention. |
| Animated GIF preview/export | Nice to have | Sample existing clip or turntable recipe for review/sharing; GIF colour/transparency/timing limitations do not affect native sprite metadata or authoritative PNGs. No separate animation engine. |

#### Three complementary editing modes

**Slice mode:** expose the chosen X/Y/Z lattice plane and integer slice index, linked crosshair/selection in 3D, optional adjacent-slice preview. A brush, erase or fill operation targets the explicitly selected canonical part/plane. Selection/mask tools, line/rectangle/fill/mirror or brush conveniences may be staged; edits are bounded, reversible and do not unintentionally affect other slices. This is precise voxel authoring, not an entire standalone pixel illustration application.

**Surface mode:** navigate the 3D viewport and select, paint, add or remove visible surface cells/faces. When selecting a pose, resolve the stable rest-space cell and part; show occlusion and coordinate ambiguity. Add adjacent cells in a clearly selected part-local direction/depth; never invent world-grid placement from a transformed preview. Arbitrary topology/index changes update/remap identities as specified in §5. Keep controls for brush size, selection and repeatable transactions without importing a full mesh sculptor.

**Projection mode:** paint from a rendered 2D view, pick the canonical cell/material through the shared ID/depth buffer, and re-render every affected projection. Support explicit global cell/material edits vs frame-local raster overrides; visible surface picking is not an operation on all cells in the ray. A transparent/background click requires a depth/face/slice choice to add geometry. For semitransparent layered appearance, define deterministic visible-surface pick/selection behavior, surface ambiguity when multiple contributors exist, and never blend IDs. Rigless/raster-only projects have appropriate controls without invented cell IDs. See §5 for required persistence across animated poses.

All three modes share canonical editing commands, transaction/undo, selection identity and revision-driven cache invalidation; do not implement three conflicting editors or independently rasterize and overwrite canonical geometry when switching view. Preserve original references and alpha. Workflows must be usable for humanoids and static objects alike.

#### Palette, material and rendering implementation guardrails

- Use per-object/part palette IDs plus palette-entry keys (or a documented equivalent); shared palettes are explicit references. Pick a cell or pixel to highlight its actual source index, palette and material, not merely the post-lighting RGB value. A palette/material edit must preserve unrelated palettes by default, with explicit shared edit or make-unique behavior.
- Keep base palette and semantic material assignment independent from renderer effects. An opacity of zero is appearance, not automatic geometry deletion. Indexed engine export maps the actual rendered output to target palette/alpha policy, reports quantization/unsupported transparency, and does not overwrite canonical colours or occupancy. Preserve existing PLAYPAL code paths.
- Store retro rendering settings as validated, versioned generic recipes. Support camera/scale, lighting direction, shading/ambient occlusion, optional emissive/shadow and selected pixel/edge/dither/AA controls where implemented. Display sensible bounded controls; keep high-cost effects optional. Core output must remain available with no effects, no GPU-only optional feature and no AI. Measure cost and define deterministic test scope instead of promising bit-identical GPU output across platforms.
- Colour, normal, depth, silhouette, part/material and integer ID passes share camera/pose/anchor; document normal coordinate space, depth convention/units, alpha and pass encoding. Effects that extend or blend the silhouette (e.g. outline, shadow) are derived appearance; non-cell pixels need explicit no-geometry/overlay selection semantics. Keep unfiltered ID and geometric silhouette passes separate from final styled raster.
- VOX codec audit includes a round-trip of an original multi-colour asymmetrical static fixture: supported palette, occupancy, dimensions, orientation and part transforms where supported; explicit limits, unknown chunks/unsupported rig metadata, bounded file parsing. Never claim arbitrary MagicaVoxel/Qubicle/other proprietary file compatibility without verifying exact format. Preserve canonical archives and rigged GLB as separate outputs. Slice PNG manifests preserve axis/order, origin, scale, dimensions, transparency and intended palette; test a rest-space slice reconstruction on a small fixture when implemented.

#### Animation and scene-production boundary (explicit exclusion)

Keep the existing basic rigging, FK/IK pose corrections, simple keyframes, reusable clips/state definitions, limited compatible animation import/export, playback/scrubbing, sample-at-time and asset-level render sequences. Those directly serve reconstruction, all-frame persistent editing and both game adapters. M1 still proves its tiny looping walk and rigged GLB output; later motion-reference fitting remains a legitimate assisted workflow, not general cinematic animation.

**Do not implement** SpriteStack's custom grid/keyframe automation/time-flow or curve-composition editor, procedural animation automation framework, custom advanced graph editor, particle simulator/editor, cinematic scene compositor/shot editor, sequencer for multi-character scenes, advanced material/shader graph editor, full-featured mesh modeller, general-purpose 2D illustration editor, or scene-level physics. Do not add an advanced authoring dependency simply to match another product's roadmap. Generic 2D assets and simple game-asset state changes are still in-scope according to the staged asset taxonomy; effects can be authored elsewhere/imported as sprites without simulating particles inside SpriteJank.

**Blender is the designated optional external environment for complicated rig/motion editing, nontrivial geometry work and scene animation.** Deliver validated rigged/unrigged GLB; investigate compatible clip/3D import in later stages with explicit conversion limits and a preserved source document. Do not promise arbitrary lossless Blender project import or .blend generation. Native Blender is neither a browser runtime dependency nor a prerequisite for visitors editing, posing, rendering or exporting the prepared demos.

#### Incremental functional verification (after M1)

- Verify layer/surface/projection edit agreement and linked selection on an asymmetric fixture (including undo/redo, part-local bounds and no hidden-cell paint). Existing M1 persistent-edit gate stays unchanged; broader tooling tested as it lands.
- Create two parts with overlapping numeric palette indices but distinct palette identities; recolour one entry and prove the other does not change. Preserve base palette/material ramp and canonical occupancy across lighting/quantization/opacity changes and export.
- Validate object duplication/shared-vs-local edit, transform and socket integrity; compare canonical data before/after export and after save/load.
- Load/export VOX and slice fixtures, inspect output in an independent compatible reader or compare known occupancy/palette data. Record exact supported options, errors and round-trip losses. Test 2D-only imports and later 3D voxelization separately.
- Render the same asset under horizontal and elevated recipes with optional simple effects enabled/disabled; lock ID/depth/anchor conventions; compare PNG passes and engine payload structural/runtime tests. GIF/advanced effects/mesh import do not block M1 or the core native export proof.

### Engine-independent render/export profile contract (mandatory)

Core imports canonical asset and profile, samples clips and cameras, and produces a versioned intermediate manifest + image/data buffers. Adapters receive that representation read-only, validate profile capabilities and write target artifacts. They may add target metadata, quantize, crop, convert offsets, map animation states or flatten/pack layers; they must never mutate the canonical scene nor reimplement reconstruction, posing or core rasterization. A profile loads by validated schema, not by hard-coded engine conditionals spread across UI and runtime.

```text
canonical assets + rigs + sockets + materials + clips
  -> generic pose sampler
  -> generic cameras / rasterizer / layers / IDs
  -> validated frame manifest + images
  -> JSON profile -> adapter registry
       -> doom-vanilla / doom-id24
       -> flare
       -> future d2-classic
       -> generic PNG/atlas/GLB (GLB from canonical geometry/animation)
```

Profile settings must explicitly cover:
- Unique profile ID, schema and adapter ID/version, asset class, capability/required-mode declarations.
- Projection type (orthographic/elevated/camera-relative; additional projections only after implemented), pitch/yaw/roll or transform, scale/world units, target height/dimensions, cropping/transparent padding, baseline/anchor/pivot, origin, pixel aspect, projection-to-screen coordinate conversion.
- Ordered true azimuth array in degrees, direction index/order, optional explicit mirror pairing and whether safe for asymmetrical materials/equipment. Support 1, 4, 8, 16 and other bounded view sets; no fixed Doom array lengths.
- Animation-mode -> clip/state mapping, frame sample times/rate, rational/tick conversion, loop/one-shot, event markers and required/directional/non-directional frames. Support state-based/rigless frames as well as skeletal clips. Time is independent of target frame rate.
- Render passes, equipment sockets, layer/visibility group mappings, draw order policy, optional shadow, emissive/base-colour/baked-lighting policy; indexed vs RGBA palette mapping, transparency, material ramp handling, shading, AA and alpha threshold policy. Rendering settings reference per-object palette/material IDs and optional supported retro effects; adapters receive derived pixels and metadata instead of changing source palette. Origin/ground anchor and logical collision/placement bounds separately from crop rectangle; adapter capability-gates native metadata.
- Target path/name conventions, metadata mappings, strict missing-frame behavior, validation limits, packing options; target plugin/patch output requirements. Validate normalized archive paths; reject absolute paths, traversal, unsafe URLs and oversized payloads; no arbitrary executable code from JSON.
- Intermediate frame manifest: project/profile revision, asset/clip/state ID, sampled time and direction, transforms, width/height, untrimmed canvas rect, crop and pivot, render layer ID and draw order metadata, frame/pass hashes, palette, image refs, warnings/fallback provenance. Stable sort; deterministic output. No adapter silently invents authored frames.

Illustrative JSON profile (not an established implementation schema):
```json
{
  "schemaVersion": 1,
  "id": "flat-eight-rgba",
  "adapter": "png-atlas",
  "assetClass": "character",
  "camera": {"projection": "orthographic", "pitchDegrees": 0, "targetHeightPx": 128, "pivot": "ground"},
  "directionsDegrees": [0, 45, 90, 135, 180, 225, 270, 315],
  "mirroring": "none",
  "animation": {"walk": {"clipId": "walk", "sampleTimesSeconds": [0, 0.25, 0.5, 0.75]}},
  "layers": {"mode": "flattened"},
  "color": {"mode": "rgba", "alpha": "transparent"},
  "strictMissingFrames": true
}
```

A second profile can change pitch, angle count, resolution, layer mode and adapter without changing the asset. Camera pitch and engine-specific direction indices are calibrated against references, not assumed from the example. Third test profile with new angle order and resolution using existing generic adapter must require **a JSON file only**. Unsupported profile values must fail with clear diagnostics rather than silently falling back. Adding a *new binary format* can require adapter code, never cross-cutting core modifications.

### Layered character/equipment output (FLARE and future Diablo II)

The compositor must support named export groups independent of semantic parts/bones (body, armour, left/right hand, head, shield, item, effects, etc.). Export either flattened scene or individual transparent images from identical camera, canvas anchors, pose and time. A shared depth/ID pass produces provenance and ground-truth flattened frame; don't simply use independent per-part automatic cropping. Support per-direction and where necessary per-frame order as a generic data capability. FLARE's existing direction-dependent layer order and Diablo II's COF order conventions are different; translate, validate and reject unrepresentable cases.

A per-layer global draw order cannot always reproduce per-pixel occlusion when parts intersect or interleave. Detect this via depth-aware flattened oracle vs reconstructed layer composite. Use valid layer splits/visibility masks where target supports them, or report mismatch and ask artist to fix/flatten explicitly. Never declare engine compositing exact based solely on separate PNGs. First test deliberately chooses simple equipment poses whose order is representable. Later test crossed limbs/weapon overlap as adversarial case.

### Static items and camera-relative equipment

Assets may be unrigged, single-bone or mechanically rigged. Pickup/inventory/first-person recipes reference the same canonical weapon/item asset and material IDs, with distinct target size, view, pivot, animation and socket transforms. Arms/hands belong to a separate rig/group; equipment is not painted permanently into the character or viewmodel. Offer authored event metadata for fire/reload/equip/attack but do not imply every target implements a reload/equip state or that the editor controls engine behavior. Target capabilities must distinguish standard supported states, custom optional behavior and editor-only preview clips. Model and animate fictional assets visually only.

### Asset taxonomy and world/map object contract

Build the common schema around capabilities, not around a biped character. One asset may be rendered by multiple recipes, e.g. a weapon as a held viewmodel, a world pickup and an icon. A prepared environment prop, inventory item or projectile does not require a skeleton.

| Class | Canonical authoring model / proof | Delivery priority |
|---|---|---|
| Character / creature | Multipart geometry, arbitrary skeleton, pose/clip, materials | M1 humanoid proof; non-humanoid templates later |
| Equipment | Independent asset, attachment transform/point, equipment layers | M1 one socket; M2 reusable set |
| First-person viewmodel | Camera-relative recipe, optional hands/weapon mechanism | M2 Freedoom demo |
| Pickup / inventory | Static or animated object, world/icon recipes | M2 both engines |
| Environment / scenery | Rigless or simple joint, ground or fixture anchor, optional wind/light variants | M2 Freedoom light fixture and FLARE tree |
| Destructible / interactive prop | Named intact/damaged/broken, off/on/open/closed visual states or mechanical clips | Data contract now; extend later where supported |
| Projectile | Optional geometry or conventional 2D strip, orientation/anchor, loop/sequence | Later adapter/asset class implementation, not a separate public demo |
| VFX / decal / ground shadow | Raster-only or generated render pass, optional sprite sequence | Later; no mandatory reconstruction |
| World tiles, terrain, levels | Not the asset authoring system | Out of scope |

- Scene props have a stable local origin, explicit anchor type (ground, wall, ceiling, mount or user pivot), ground height/pivot, unit scale, visual bounds distinct from collision bounds/optional simple proxy, facing and placement/rotation metadata. Do not infer collision from transparent pixels or automatically change engine collision when recolouring a sprite.
- A light fixture may have off/on or emissive variants; a tree may use static silhouette or optional wind animation. These are appearance/visual recipes, not promises to create dynamic lights, add physics or change map geometry. If a target has no native state, collision or placement metadata for the selected slot, disclose that; export editor-side metadata separately and validate native visual replacement using existing supported scenery slots. Fixture test maps only for QA, not a level editor.
- State-based destruction can use independently authored intact/broken geometry versions or visibility/material changes. These are named visual snapshots; do not require bones, physics simulation, real-time fracture, branching AI or game logic. Support generic state IDs, optional clip/frames/time and transition metadata; runtime behavior is the destination game's responsibility.
- A pure 2D imported effect may contain only frames, anchor, timing, alpha, palette and metadata, with explicitly absent geometry/rig and no GLB output. Its frame-local edits never pretend to propagate to a nonexistent 3D source. Support generic 2D export paths and preserve v1 offline workflows. This is architectural extensibility; building an effect editor or projectile behavior is not required in M1/M2.

### Reusable local libraries, rig and animation contracts

- Local project/library may contain independent reusable heads, bodies, limbs, clothing, armour, weapons, props, materials and animation clips. Use stable asset ID + revision, named semantic socket and bone IDs, declared coordinate convention/units and attachment transform, optional compatibility/rig signature, material slots and provenance. Actual sharing/packaging/import may use versioned archive; no mandatory central service.
- Composition uses independent asset references and instance bindings; allow copying/making unique before edit; make shared-vs-local scope explicit. When exporting a portable archive include dependencies or verified hashes with clear missing-asset diagnostics. Replacement head/limb/equipment compatible with socket can preserve clip and unaffected IDs; incompatible swaps need mapping/artist confirmation, not silent auto-rigging.
- Generic acyclic bone hierarchy, explicit bind transforms, IDs/parents and optional constraints. Templates for humanoid, quadruped, multi-limbed or mechanical hierarchies are UI conveniences, not schema enums that constrain arbitrary rigs. Validate cycle, missing bone/parent, socket and animation target IDs, transforms/units, invalid bindings. Rigless assets use static transforms/visual states; mechanical model may have one rotational joint.
- Generic, reusable clip/state names or IDs (e.g. idle, walk, run, jump, crouch, attack, reload, equip, hit, death, custom; for props off/on/open/close/intact/damaged/broken). Semantic name is not a target-required frame/code. Store duration/timebase, sampled or keyed transforms, state snapshots, visibility and material changes, interpolation, loop/one-shot and in-place vs root-motion policy. Timing markers may name footsteps, release/equip or effects; markers are metadata, not simulation. Map explicitly in target profile; fail unsupported mandatory transitions or state mappings. Retarget by explicit bone/socket compatibility and artist review, not by matching arbitrary names alone.
- Keep M1 limited to current synthetic walk and one equipment attachment/head swap. M2 ships only clips/data needed for the nine demos, including simple static/visual-state examples; no comprehensive animation pack, quadruped solver, full automatic retargeter or full prop state machine as extra requirements. Add robust libraries and more complex templates after core gate.

### Appearance materials, lighting and shadows

Canonical material IDs group cells/surfaces by meaning (armour, cloth, steel, skin, leather, wood, glass, emissive). Each may use colour ramps and shading indices; reassign or recolour a material once and preserve valid shade relationships everywhere rendered. Support explicit independent palettes and shared palette assets; a numeric palette index is meaningful only in its palette scope. See SpriteStack-inspired suite above. No requirement for a full physically based shader editor. Distinguish geometry (where surfaces exist), base colour/material (persistent appearance) and scoped raster overrides (intentional frame-only correction). Keep baked lighting distinct from base colour where possible. Imports with baked lighting embedded in raster are underdetermined; let artists reinterpret colours, do not assert recovery of intrinsic albedo. Design optional emissive mask/variant, separate ground shadow, ambient shading, depth/normal passes, and shared camera/anchors for overlays. Export only supported passes per adapter, supply generic passes where appropriate. M1 keeps existing base-material recolour + silhouette/depth/ID requirements; sophisticated lighting, effects and shadow generation are later work. M2 prop examples may use a simple on/off ramp or separate static states, not live lighting simulation.

### Future 3D input / 3D-to-3D pathway

Core product pipeline must not assume every project starts with raster reference. Plan explicit user-supplied/original or appropriately licensed 3D import (e.g. GLB, after format and dependency audit), conversion/voxelization with documented lattice/calibration, source reference preserved separately, visible loss/rig/UV/material conversion warnings; never claim lossless arbitrary mesh or animation round-trip or replace original mesh. From imported canonical parts, reuse same assembly, rig, renderer and GLB export. 3D -> 2D and 3D -> edited 3D are desirable workflows, not required additions to M1. Native GLB output remains mandatory first slice. Generic 2D-only pathway is also supported over time without inventing volumetric geometry.

## 5. Persistent edits: crucial technical contract

Render colour, silhouette/alpha, depth, and integer ID buffers from the **same camera, pose, geometry and rasterization policy**. Include part identity, material ID, normal (where supported), time/frame, camera ID, pixel position and revision in frame metadata. ID buffer is unfiltered, no blending or AA. For high-resolution or supersampled visual output use deterministic pick resolution or present multiple contributing cells; never interpolate integer IDs.

Pixel clicks should resolve the visible surface, not change occluded cells accidentally:
1. Read ID of visible canonical cell (or canonical face if used).
2. Resolve stable part/cell in bind space. At arbitrary poses the render uses bone and part transforms; identity travels with geometry, not a rounded world XYZ.
3. Apply edit to canonical data, undoable. Invalidate affected render caches. Re-render views/clips with current revision.
4. Verify same voxel appears changed wherever visible, remaining hidden where occluded. Other material groups untouched.
5. No-pixel/background click has no unique 3D depth; adding new geometry requires explicit layer, surface extrusion, part/face or depth selection. Erase distinguishes removal of canonical voxel (global) from frame-local paint/mask. Multiple overlapping cells need depth/selection policy. User sees scope before modification.

For mid-animation geometry editing: test rotating a forearm whose local voxels retain identity; change a distinctive cell in one posed view. Rest pose, other angles, every pose that exposes that cell reflect the change. A later head/limb replacement preserves the skeleton/clip where compatible and does not orphan valid IDs.

Material recolour changes a ramp or material mapping (shade index stays intact) rather than flattening all surface detail. Geometry edit after asset split must preserve or explicitly remap IDs. Label the frame local override as such; do not pretend it is a geometry edit.

## 6. Optional conditioning workflow — NOT part of the first paid-free slice

AI input image/video synth drifts in pose, proportions, anatomy, equipment and colour. Canonical geometry + rig constrains shape and timing, while appearance layer remains optional. Voxel reconstruction does **not** guarantee that hallucinated/added details in generated output are consistent. Geometry/ID passes guarantee persistent edits only for identifiable surfaces; generated appearance with no reliable correspondence must stay a scoped raster override/candidate until artist maps or promotes it. Measure drift against posed silhouettes/landmarks/parts rather than pretending model compliance or automatic global propagation.

- Generate consistent silhouettes per keyframe/view; export fixed camera, scale, pivot, frame time, RGBA/base colours, per-part labels, depth, skeletal keypoints, optionally normals. Each file references current canonical revision and a frame manifest.
- Send selected conditioning frames/reference image to a suitable image or video generation system only after explicit approval. Conditioning availability and strength depend on the actual model/API; do not promise that a prompt-only service accepts ControlNet-style controls, depth or video masks.
- Validate generated results against silhouettes (IoU, missing/excess pixels), landmark residuals, part/colour drift and discontinuities. Inconsistent generated frame becomes an editable candidate, not authoritative geometry.
- Let artist accept, reject, paint, crop or regenerate individual frames; no automatic paid retries.
- Fully local deterministic mode must always work without a model/key. The prior skill's gate still applies: state provider/model, exact request/strip/frame count, cost or unknown, data sent, command, and wait for explicit scoped user approval. No key logging or source changes with secrets. Offline tests must not call generation.

Research future open-source conditioning models or local APIs separately; do not choose a mandatory model now.

## 7. First vertical slice — acceptance-driven plan

**Goal: one original, simple asymmetrical voxel humanoid reconstructed from raster references, rigidly rigged, edited persistently during motion, and rendered/exported entirely in the browser to two materially different games.** No paid AI, photoreal art, massive part library, general-purpose animation creation or arbitrary reconstruction. The same fixture is the oracle, first demo and test. A Doom-only proof is insufficient. Do not wait until the whole Doom-specific workflow is complete to integrate FLARE.

Milestone 1 deliberately limits runtime scope to a walking actor/animation replacement in each open game, plus one independently rendered equipment component in the FLARE path. Use actual target-required frame counts, names, state mappings and palette/scale constraints; if a test state's missing states need placeholders, disclose them and fail production-strict validation. Avoid padding the slice with handcrafted nine fully polished examples. Gate 5 proves both adapter boundaries and is part of M1; the complete demo suite is the public POC milestone immediately afterward.

### Gate 0 — safety and integration audit

- Read AGENTS.md and actual repo, run v1 relevant tests/builds, document output, preserve v1 behavior; don't overwrite original branch/projects.
- Complete §3 WASM spike, pin sources, select adapter boundary.
- Build a small browser project with existing web stack. Verify offline after assets loaded, including no external API calls. Plan static output paths relative to the GitHub Pages repository subpath; no hidden API server endpoints.
- Audit FLARE runtime version, game data/animation definition and layer-order formats, available test character/enemy slot and mod loading mechanism. Pin public fixture sources and implement two thin packaging paths early. Create an original asset and serve both adapters from the same generic frame manifest. Before heavy UI development, independently load minimal test artifacts in each runtime where available; report blockers.
- Produce a brief architecture decision record with code reused vs adapted vs new. Report unresolved risks before expanding scope.

### Gate 1 — reconstruction / correction

Create an original asymmetrical synthetic humanoid using simple coloured voxel primitives (not an iconic game character). Around 32–48 cells tall with separated arms/legs if needed; head and forelimb have distinctive coloured marker cells, consistent palette. Make raw and ground-truth assets deterministically from code.

1. Render ideal orthographic front, side, top and optionally opposite views of bind pose; separate hidden ground-truth occupancy for evaluation, not reconstruction input.
2. Import and label images using editable registration. Reconstruct visual hull and assign colours. Compare rendered masks to targets by IoU, missing and excess pixel counts. Keep 3D occupancy comparison separate: silhouettes cannot uniquely determine interior/concavity or occluded colours.
3. Introduce one shifted/distorted/incorrect reference in a copy. Show conflict, permit manual alignment/mask correction, view exclusion or controlled relaxation; never silently erase the character because art disagrees. Ensure clean version still passes.
4. Demonstrate adding/deleting/recolouring voxels and undo/redo.

### Gate 2 — assisted parts and rig

Use front/side correspondence on one standard humanoid. Artist sets/corrects head/neck, torso/pelvis, shoulders/elbows/wrists, hips/knees/ankles. Use the available template and geodesic split/seeded parts; show suggestions and permit overrides. Bind head/torso/upper/lower limbs to separate rigid bones, create one right-hand socket; joints can be fractional.

Prove the anatomy doesn't need a learned model. Report landmark reprojection residuals across two calibrated views. Produce a reproducible rest rig. Apply a tiny looping, authored 4-key walk clip (or upstream `walk_cycle` if robust). Validate keyframe playback, no NaN/cycles, unchanged rest occupancy, predictable part/world transforms and consistent time/pivot.

### Gate 3 — persistent edit & modularity

At a non-rest walk pose use pixel picking in one off-axis render. Recolour a distinct selected forearm cell in canonical geometry. Confirm all visible projections in every frame use updated colour; underlying voxel ID and unrelated cell data are stable. Demonstrate undo/redo, occlusion and no-pixel click.

Swap the head for a second simple original head compatible with the neck attachment. Recolour armour (e.g. green -> blue while preserving ramp). Attach, remove or swap one simple held equipment prop using hand socket, not baked into arm geometry. Render both assembled variants without regenerating source images. No real-world weapon simulation needed; equipment can be a stylized inert prop. Render body and gear independently with shared canvas/pivot and compare their depth-aware composite against the flattened view. Verify removing equipment never changes underlying body geometry or unrelated animation keys.

### Gate 4 — output, portability and browser demo

- Render chosen rest pose plus 4 sampled walk frames across eight true azimuths using fixed orthographic scale and ground pivot. Render a second elevated orthographic set from precisely the same asset, including separate equipment pass and flattened reference. Camera parameters explicit in JSON. Export transparent PNG(s)/atlas, metadata, silhouettes/depth/ID/material passes and deterministic portable project archive. Sample angles and clip times explicit; no AA default for classic tiny sprites.
- Validate 64/128/256/512px **target-height presets** with bounded sizes and identical scene revision, camera anchor/world scale and logical pose. These are output profiles, not claims that all game engines accept those sizes or that scaling adds missing detail.
- Export minimal rigged GLB: part geometry, palette/materials (vertex colours or portable mapping), nodes/skeleton, inverse bind matrices, valid rigid weights where applicable, clip. Validate glTF structurally, load in an independent viewer and, if Blender available in QA, import and observe two poses. No automatic .blend round-trip requirement.
- Save/export project and load under a new project ID, retaining raw references, part/cell IDs, materials, joints, clips, sockets and render profiles. Repeat edit test after reload; keep v1 archives unmodified.
- Serve the pre-rigged original fixture and raw reference version from the static app. Browser loads the prepared fixture without a reconstruction or image synthesis job. Clone/reset, edit, timeline scrub, render and download work offline after static assets are loaded. Save archive and verify reload. Do not imply that pre-rigged fixture proves reconstruction: independently run raw import and Gates 1–3.
- Deploy locally with simulated GitHub Pages base path, run browser smoke tests with outbound network disabled; no backend calls and no paid-model configuration. Publishing itself is not authorized by this document.

### Gate 5 — engine-independence and end-to-end runtime smoke (mandatory)

1. From that identical canonical revision, render and package eight independent horizontal Doom-style views into v1-compatible Vanilla/ID24 exporter pathways. For an actual legacy runtime smoke use at least one test actor replacement/animation and a valid disposable package (with any intentionally reused states named in manifest). Check offsets and palette, and runtime in Freedoom Phase 2/Chocolate Doom. Source of truth is the original project, not WAD frames.
2. Render the exact same asset, skeleton, clip and edit revision using FLARE's calibrated elevated camera, required direction ordering and layer conventions. Produce transparent PNG sheet(s), matching animation records, and a minimal mod-directory overlay for a test actor or player visual, with separately switchable equipment wherever supported by the chosen runtime entry point. Inspect installed FLARE data to decide the minimal valid mapping; do not fabricate a schema. Run a FLARE engine smoke with the original character moving, correct ground anchor, direction changes and equipment toggle. Avoid replacing original game files. Assert that compositing simple layers in target-defined order matches the deterministic flattened reference within documented tolerance.
3. Validate native-format artifacts independently of the generator where possible. Actual runtime playback is required to call an adapter runtime-verified; if an engine cannot start in execution environment, provide exact installation/run instructions for authorized local QA, record BLOCKED, and do not count that gate as passed. A PNG preview is not an engine test.
4. Engineer a third *JSON-only* profile changing angle count (e.g. sixteen), pitch, output height or frame cadence with existing generic PNG/atlas adapter. Load it without code changes and validate the expected frame/layer/sample count, pivot and hashes. It is not a claim of Outlaws encoding support.
5. Contract tests import only shared canonical/renderer schema from core. Core must not import target WAD, FLARE or D2 adapters (enforce dependency direction in CI); adapter registry contains target selection. Two adapters accept same stable manifest version. Add adapters and profiles without modifying reconstruction, rigging, animation, voxel identity or shared rasterizer. Failures must be explicit, including unsupported settings, invalid profile, missing frames, NaN/cycles, incorrect dimensions/offsets, order issues and fallback placeholders.
6. Repeat edit on one engine preview, verify sourced cell ID and update both engine outputs from same revision. Changing profile never changes model/clip hashes; export is read-only. Round-trip exported project and regenerate both artifacts deterministically within defined reproducibility scope (canonical hashes + equivalent output pixels/manifest; do not claim arbitrary PNG encoder or cross-GPU bit-identical output without verification).

**End of first vertical slice.** Do not require a complete polished animation library, full commercial game certification, motion extraction from video, general Blender round-trip, full Diablo II packaging, AI integration, browser-built-in playtest engines or MCP server. Complete both open-family smoke paths rather than spending this slice polishing all nine demos; those are the following POC milestone. The existing two Doom release adapters remain regression targets even if first live runtime smoke uses Chocolate Doom.

### Test/acceptance checklist

| Test | Minimum acceptance |
|---|---|
| Offline | All core commands and UI work from prepared local/static bundle with network disabled; no image API/key/model needed. |
| Synthetic reconstruction | Axis-aligned simple fixture projections agree within documented pixel tolerance; record each mask IoU, occupancy IoU and residual rather than claiming unique 3D ground truth. |
| Artist correction | On deliberately drifted crop/mask, show mismatch and allow fix; measure improved residual; original input remains unchanged. |
| Rig/pose | Valid unique bone IDs, no cycles, resolved bindings, correct parent transforms; original bind-space grid unchanged during playback. |
| Persistent pixel edit | Selected visible rest-cell ID agrees across all exposed frames and directions; no false paint on occluded cells; undo restores original bytes/colour. |
| Component swap | Head swap and equipment toggle preserve unrelated cells and clip data; pose remains valid; visible output changes. |
| Raster output | Count = views × samples × required layers/passes (subject to target static/non-directional rules), manifest/pivots, transparent background, deterministic pixels in pinned configuration, contact sheet. No accidental mirrored asymmetry. |
| Cross-engine immutability | Same project revision/IDs/hash/clip exports to both Doom and FLARE; after edit both outputs change predictably; adapters never mutate canonical geometry. |
| Layer composition | Equipment independent of base character; same anchors/time; representable target layer order matches flattened oracle; invalid order detected and flagged. |
| JSON-only extension | Add or modify a third generic profile to change pitch/angles/resolution/cadence and render without any core code change. |
| Runtime smoke | Original fixture visible and animates correctly in both pinned Chocolate Doom/Freedoom Phase 2 and FLARE/Empyrean Campaign; blocked or failed is not passed. |
| Static launch | Preloaded original demo is usable and exportable from simulated Pages subpath, including with network disabled after load, clean storage and no generator/key/login; raw counterpart separately reconstructs. |
| 3D output | Valid GLB, joints/weight/bind/animation data, renders at 2 visibly different times, note Blender test status. |
| Ports / regression | Compare browser adapter with native Froxel oracle where used. Existing v1 full/compact archives and both build adapters still pass tests. |
| Game export | WAD offsets/names/ranges, sprite columns/palette, map/deh/GAMECONF policy; FLARE sheets/animation metadata, mod-overlay path and direction/layer mappings; report real/fallback counts separately. Full native compatibility requires separate real runtime tests. |
| License/fixture integrity | Every bundled input/generated derivative/reference has explicit origin, version, license, notices and hash; no retail IWAD/MPQ, no hidden downloads, no undisclosed unlicensed art. |
| Persistence | New project save/load retains IDs, rig/clip, part/socket data, config; no overwrite without consent. |
| Performance | Record browser/device, CPU/WASM time, memory, dimensions, render FPS/timing; set measured targets after baseline. Initial working fixture needn't be optimized for 512px characters. |

Failures/blockers must be reported with reproduction steps and no fake "passed" screenshots or test results. Do not assert pixel art accuracy by eyeballing one frame; provide a reproducible contact sheet and validation metrics.

## 8. Engine targets, open test suites and bundled public demonstrations

### 8.1 Required public target A: Doom-compatible Freedoom

- **Freedoom Phase 2** (freedoom2.wad) default independent Doom II-compatible IWAD for public dev/QA; upstream BSD 3-Clause notices and credits required. Phase 1 is for original Doom/Ultimate Doom mods, not the Phase 2 baseline. Verify version and individual bundled art provenance.
- **Chocolate Doom** strict legacy-oriented QA. Classic sprite WADs may need -merge rather than -file and separate DeHackEd input.
- Keep Vanilla and ID24 package generation from v1 distinct, valid complete frame sets, DeHackEd/GAMECONF/UMAPINFO and original generated test map as applicable; report authored vs fallback frames. Actual commercial Vanilla executable and DOOM + DOOM II/KEX validation uses licensed installations, not assumptions from open-source proxy. Preserve eight nonmirrored angle option; mirrored optimisation is explicit.
- First-person viewmodel uses screen-relative placement, target weapon sprite naming/state/offset rules and validated palettes. The first-person camera profile is not a world billboard profile. Doom vanilla limits weapon slots/states and reload behavior; export supported attack/raise/lower/idle variants plus editor-only reload/equip previews or explicit modern/custom mapping. Do not claim arbitrary new Vanilla weapon behavior from sprite replacement alone.
- Item and environmental scenery use static or explicitly animated world sprites; a light fixture's on/off states may be preview/editor-only if selected native decoration cannot switch states. Export inventory/first-person recipes separately if supported. A pickup and held weapon can reference same canonical equipment asset plus independent hand/arm layers/clip.
- If browser playtest later offered, study [Cloudflare doom-wasm](https://github.com/cloudflare/doom-wasm) (GPL Chocolate Doom WASM port; integration/patch and license feasibility not verified); optional independent component, not a mandatory dependency or blanket licensing exception. Browser-facing export is mandatory; embedding runtime is not.

Documentation / references: [Freedoom repo](https://github.com/freedoom/freedoom), [Phases and compatibility](https://freedoom.github.io/download.html), [reuse info](https://freedoom.github.io/about.html), [Chocolate Doom](https://github.com/chocolate-doom/chocolate-doom), [FAQ](https://www.chocolate-doom.org/FAQ.html), [v1 README at verified commit](https://github.com/pipebrain/SpriteJank/blob/663075b5193ee3f03c98ee205264377823c56b1e/README.md). Freedoom is data, not its own runtime. Passing its runtime smoke is not identical to official DOS or KEX certification.

### 8.2 Required public target B: FLARE

[FLARE engine](https://github.com/flareteam/flare-engine) is GPLv3+; [FLARE: Empyrean Campaign](https://github.com/flareteam/flare-game) art/data is CC-BY-SA 3.0 or later. [Artwork Blender source files](https://github.com/flareteam/flare-game-art-src), [credits and per-asset licensing](https://github.com/flareteam/flare-game/wiki/Credits), [direction-dependent hero layer file](https://github.com/flareteam/flare-game/blob/master/mods/fantasycore/engine/hero_layers.txt). Review the *specific* chosen assets, credits and exact pinned versions; dual/other licenses may apply. CC-BY-SA allows redistribution/modification with notice, attribution and share-alike, is not unconditional MIT/CC0-style permission. Derived art carries appropriate obligations; separately license software and original project assets. GPL engine code must not be incorporated casually into core. Source of art may include authored Blender files; verify source file rig and animation availability rather than presume all are ready.

- FLARE is an open-source 2D action RPG with its own native transparent PNG sheets, animation/state definitions, mod-overlay convention, configurable directional draw order and independently authored layered armour/equipment; it is neither a Doom engine nor Diablo II binary-compatible.
- Create isolated FLARE adapter from target's documented/inspected runtime format; direction mapping, elevated camera and anchor/world scale, layer order per direction, sprite sheet layout and animation state timing are data/profile concerns. Pin runtime/game version and verify exact accepted paths, declarations, dimensions, mod loading and target-specific behavior. Use open format PNG and target data; don't assume invented JSON is directly consumed by FLARE.
- Public demo includes character, equipment set, item and environmental tree/scenery object. Inventory icon is not the same as ground/world sprite; derive both from same asset with distinct projection/scale/pivot as needed.
- FLARE provides a quantitative reference opportunity: choose appropriately licensed Blender source model, render controlled orthographic references at documented calibration, reconstruct from rasters **without giving the reconstructor the 3D oracle**, compare occupied voxel ground truth (where voxelized at defined lattice and method), silhouette IoU and joint/pose residuals. A continuous mesh isn't voxel ground truth until voxelized by an independently recorded method. Keep original model/source as QA reference; pre-rigged demos do not count as reconstruction success.
- Do not handwave geometric layer interleaving: compare target layer composition with flattened oracle. For first target smoke use simple representable poses, then add adversarial cases. Respect each target's actual layer restrictions.
- Ready-to-use FLARE content is independent of commercial Diablo II data; therefore CI/public demos can be reproducible without user purchase.

### 8.3 Later compatibility targets: Diablo II and others (not public POC prerequisites)

**Diablo II legacy/classic (2000 + Lord of Destruction)** is a compelling third native adapter, because of elevated projection, compressed multi-direction frame sequences, separate equipment/body layers and COF per-frame/direction layer order. Useful research:
- [SixDice](https://www.bahj.com/sixdice/) reads/writes DC6 and DCC; investigate actual code availability/license before incorporating anything; a freely downloadable utility is not necessarily reusable code.
- [OpenDiablo2](https://github.com/OpenDiablo2/OpenDiablo2), [LICENSE](https://github.com/OpenDiablo2/OpenDiablo2/blob/master/LICENSE) GPLv3 archive and [DCC library](https://github.com/OpenDiablo2/dcc) format reference (separately verify DCC library-specific license and encoder completeness before reuse). [MergeDCC](https://www.allegro.cc/depot/MergeDCC/) demonstrates compositing; verify reuse rights. Archived/incomplete engine is not proof of native retail compatibility.
- [D2-MCP](https://github.com/diablo2org/D2-MCP) MIT-licensed code; [sprite docs](https://github.com/diablo2org/D2-MCP/blob/main/docs/sprites.md) describe local DC6 and COF inspection / DC6 encoding; exact DCC encoder support and round trips not established. [AbyssEngine](https://github.com/AbyssEngine/AbyssEngine) is another engine research reference. None confers rights to Blizzard art.
- DCC/DC6 compressed sprite data, COF layer order/state/timing, palette and origin/direction/frame conventions, character part keys, animation data tables and archive loading all need separate testing. Implement minimal original test actor then layered character/equipment; do not claim full compliance on decode alone or conflate D2R with legacy.
- No known verified full Freedoom-like redistributable Diablo II replacement dataset. Owner's lawful discs/installed classic game data can enable private local QA; no uploads, keys, MPQs, copied sprites, or redistribution of original art. D2 format fixtures generated from original art/publicly licensed sources only, include attribution and rights; D2 runtime testing optional/private until later adapter work. Test native validity and adapter license before calling it supported.

Prior exploratory candidates, not commitments:
- Dark Forces: independent directional WAX sequences, [The Force Engine](https://github.com/TheForceEngine/TheForceEngine) GPL-2.0 and [DF21 WAX File Generator](https://df-21.net/wiki/?title=WAX_File_Generator). Outlaws: Jedi-derived NWX sequences, [NWX Editor](https://www.paleface.net/fileutil.html), [MIT Outlaws-RE archive tools](https://github.com/glampert/outlaws-re), [MIT OutlawsX](https://github.com/Zbyl/OutlawsX). The Force Engine's Outlaws playback was still planned when checked. Investigate true directions, source pixel resolution, metadata and target encoders, not merely display resolution.
- Shadow Warrior/Blood/Build: useful for sprite + voxel format or native voxel rendering stress, but proprietary content must remain optional/user-supplied; investigate exact tools and code/art licenses before selecting. NAM/WWII GI are late Build-era examples, not verified native sprite-size upgrades.
- Marathon/Aleph One: [GPL engine](https://github.com/Aleph-One-Marathon/alephone), [GPL ShapeFusion](https://shapefusion.sourceforge.net/index.php.html), high-resolution replacements; original [data-marathon-infinity](https://github.com/Aleph-One-Marathon/data-marathon-infinity) available under limited terms, not a verified generally reusable art set. Not the locked second target.
- [Doom64EX+](https://github.com/atsb/Doom64EX-Plus), [UZDoom](https://github.com/UZDoom/UZDoom) + Freedoom RGBA/higher fidelity profiles are future possibilities, not replacement for strict Vanilla/ID24. [Blasphemer](https://github.com/Blasphemer/blasphemer), [Anarch](https://github.com/szymor/anarch) possible public dataset investigations. [OrthoVoxel Studio](https://github.com/felirami/orthovoxel-studio) and [Demiurg](https://github.com/NCrashed/demiurg) possible algorithm references if Froxel port obstructed; verify licenses/capabilities. Neither required.
- 64/128/256/512 px are proposed output-height presets, not native game sprite dimensions or guarantees of engine acceptance. Increased pixels alone cannot recover hidden geometry/detail. The renderer must support varied angles and elevation without assuming them based on the game title.

### 8.4 Locked bundled POC demo projects (nine, no model required)

Public static bundle / repository release must include these **openly redistributable, ready-to-load editable project files**. IDs below are proposed stable names; exact chosen upstream character/item asset IDs and licenses to be audited and pinned. If any specific source asset cannot be cleared, substitute another documented eligible asset in the same category rather than removing the demo. Use no proprietary assets and do not fabricate downloadable files or provenance. These are deliverables to implement, not files this handoff claims already exist.

| ID / Demo | Input / prepared project | Matrix of user-editable proof and target artifact |
|---|---|---|
| freedoom-character | Selected eligible Freedoom actor reference frames/angles, independently aligned and artist-corrected; prepared editable separated voxel parts, skeleton, clips and socket | Recolour armour, change part/head and held item; inspect view directions; render Doom-style actor sheet and valid Vanilla/ID24 replacement test WAD(s), demonstrate in Freedoom where supported. Track complete real vs fallback frame count. |
| freedoom-item | Eligible world pickup (prefer item that can be reused by first-person example); original refs and editable item model with optional single-axis/mechanical motion | Material change, size/origin, optional spin/idle preview; valid world pickup sprite and appropriate WAD patch. Can be unrigged. Respect actual native pickup sprite view/state conventions. |
| freedoom-fp-weapon | Eligible first-person weapon references and separately editable voxel weapon, arms/hand layers, grip and mechanical joints; link reusable item asset to pickup where possible, or select an eligible matching source set | Adjust material, grip, detach/swap equipment, scrub idle/fire/raise/lower and editor reload/equip clip as supported, render screen-relative viewmodel and valid target-native replacement graphics; no required new vanilla gameplay features. |
| freedoom-light-fixture | Eligible Freedoom environmental light fixture reference(s); prepared static scenery voxel object, mount/ground anchor, optional on/off/emissive colour ramp/state | Recolour/rebuild, validate placement origin/visual and collision metadata independently, preview light on/off variant (editor-only where unsupported), export valid native scenery sprite replacement WAD and demonstrate on disposable map. No dynamic light simulation or level editor. |
| flare-character | Eligible FLARE character raster references and vetted rig source where useful; prepared voxel multipart character, skeleton, motion and sockets | Change silhouette, material and part; elevated directions, correct pivots and animation; export FLARE overlay with valid actor/character PNGs + animation data. |
| flare-equipment | Eligible matching FLARE layered armour/weapon/shield references and prepared independent equipment assets with attachment transforms; reuse character rig/clip | Swap armour/equipment without touching body; render separate layers, inspect directional draw order and composed comparison, export valid FLARE equipment mod example. |
| flare-item | Eligible item from FLARE, source raster(s), prepared static or optional small rigged model | Recolour/rebuild, render world sprite and inventory icon via distinct recipes; anchor/scale and valid FLARE metadata. |
| flare-tree | Eligible FLARE environmental tree/scenery reference(s), optionally vetted art source; prepared unrigged trunk/canopy parts and materials, ground anchor, scale, optional simple variant or preview wind clip | Recolour canopy/trunk, modify silhouette, inspect elevated placement and world sprite, separate shadow/bounds metadata where supported, export native scenery asset and correct anchoring in a disposable test map or existing appropriate test scene. Do not alter engine collision silently. |
| original-cross-engine | Original asymmetrical synthetic modular humanoid with two interchangeable heads, arm/armour material group, independent equipment/hand socket, looping clip; generated ideal & deliberately flawed raw references and separate known voxel/rig oracle | The M1 fixture generalized for public POC; edit a posed pixel, head/colour/equipment, render both projections and verify same revision. Valid Doom + FLARE sample packages and GLB. Generic high-resolution export and layer/depth/silhouette contact sheet. |

Each demo includes:
- A portable editable SpriteJank archive (extension/version chosen in schema audit; preserve v1 archive importer) containing canonical asset/part/cell IDs, material groups/ramps, references and license provenance, rig/clip/socket data where relevant, export profiles, project metadata, cover preview and expected output recipe. Read-only pristine template; open a new editable clone, allow explicit reset.
- Raw/unprocessed input bundle (source sheets, calibrated views, file provenance, camera/angle mappings, no hidden corrected geometry). Where appropriate include corrected registration/masks as separate prepared data. Mark incomplete/unknown views and failures clearly. Demo reference artwork is not proof of exact recovery.
- A short recipe inside the demo (open, recolour, replace/swap, preview, export) and target-specific validation instructions, plus prevalidated example export artifacts where license permits. Distinguish static items from fully rigged characters.
- License/credit manifest per source/derived asset, source URL/revision, sha256, original copyright/license terms/required notices, modifications and derivative-art license, authors and output hashes. Do not rely on repo-level license if individual asset has different terms. Keep open/original and user-supplied commercial data separate; never persist private imports to public fixtures.
- Verification report (inputs, expected outputs, validated schema/camera/frame count, runtime versions, pass/fail/blocked), compact contact sheet or preview. Ground-truth oracle on original synthetic fixture and any vetted independently voxelized FLARE 3D source. Do not include ground truth in reconstruction inputs.

**Demo UX and hosting gate:** GitHub Pages static site opens directly to demo gallery/start editor; a first-time user can choose demo and manipulate, animate and export within five minutes without image API, subscription, key, account, installation, backend or mandatory Blender. Use lazy/static local assets via relative repo-subpath paths; workers/WASM paths correct, no cloud model call even implied. Support static deployment build and downloadable local bundle; offline-after-load validated, with optional cache/service worker only if appropriate to versioning. Initial download of the static app/assets obviously requires connectivity unless already installed/cached. Size budgets measured; avoid bundling entire commercial game files or forcing huge downloads. Don't embed all runtime engines by default; independent runtime tests prove native validity. README gives reproducible installation/test instructions. Do not publish without authorization.

### 8.5 Open metric: measurable regression suite

- Two native engines/families, one canonical asset/clip/material set, same edit revision, valid independent outputs. A third renderer recipe via JSON only. A format adapter may be new code; adding it must not contaminate the core.
- Required public POC coverage by asset class (static, environmental prop, modular character, layered equipment, mechanical/arms, first-person camera) and export recipe (world pickup, scenery sprite, item icon, viewmodel, horizontal 8-way, elevated layered, configurable 16-way, generic 3D). Validate rigless objects load/edit/render without fake roots; fixture mount/tree ground pivot remain stable across material/state changes, visual and collision bounds independent; unsupported runtime state/metadata explicitly marked. These scenery checks are M2, not additional M1 gates.
- Later tests for generic rig/state schema: non-humanoid/one-joint graph, incompatible attachment diagnostics, independent material vs raster-override scope, static/raster-only export without artificial rig/GLB, on/off or intact/broken state round-trip and unrepresentable target mapping flagged. Include advanced tests as features land; do not block M1 on unimplemented future editors.
- Validate exact invariant hashes (canonical data before/after export, immutable bind data across poses, identities and references after save/load); same explicit input configuration produces identical logical manifest and pixel outputs in supported deterministic renderer.
- Collect reconstruction per-view mask IoU and missing/excess pixels, occupancy IoU against independent original fixture, colour accuracy/coverage with uncertainty for occluded cells, joint reprojection residual and pose error, layer-composite error, frame count/schema/palette/origin validation and runtime playback results. Set numerical tolerances by documented fixture baseline; initial exact ideal simple silhouette test should achieve intended projection match, but no promise of exact 3D of arbitrary art. Expose regression deltas and failures. High-resolution render test measures resource/time scaling, not model invention.
- Public POC completion: all nine actual ready-to-use projects and raw imports, clean-room launch/receive/reload/undo/render/download, both public native adapters pass runtime test, strict exporter report with no missing-frame masquerade, attribution manifest complete. Commercial runtime compatibility claims remain separately tested. No paid API calls. No model necessary.

## 9. Scope controls and staged roadmap

| Stage | Deliverable / exit gate |
|---|---|
| M0 | Local repo/license and fixture audit, browser/WASM feasibility spike, pinned Froxel and v1 regression results, shared adapter interface/schema, minimal two-engine packaging feasibility. |
| M1 first vertical slice | Gates 1–5: original synthetic raw/rigged asset, manual alignment, assisted rig, persistent cell edit, modular head/material/equipment, two projections + layered pass, PNG/GLB, project round trip, thin Doom and FLARE adapters, original fixture static demo. Both open-runtime smokes and JSON-only extension/adapter boundary tests; report blockers honestly. |
| M2 public POC | Complete nine bundled demo projects in §8.4; incrementally mature the slice/surface/projection, palette, assembly and sprite-rendering workflows required by those demos (see functional benchmark); strict complete Doom Vanilla/ID24 and FLARE exports for selected supported assets, eight true directional asymmetry, viewmodel/world item recipes, layered equipment and inventory, environmental light fixture/tree with placement/optional visual state workflows; attribution, regression suite, ready-to-host static build. Target-specific runtime verification incl. legacy/KEX separately where licensed installations supplied. Public app still needs no game to edit/render/export. |
| M3 | More robust motion-reference rig fitting from existing sheets/video, retargetable clips and artist corrections, full conditioning manifest exports, arbitrary calibrated view extensions where justified. Investigate native D2-classic adapter with original-art fixtures; no D2 dependency for public suite. |
| M4 | Approval-gated optional synth adapters, appearance repair/validation, enhanced high-res targets, browser playtest embedding only if feasible/licensed, optional D2 private runtime compatibility where proven. |
| Later / staged after core proof | Remaining essential SpriteStack-inspired editor tools (including audited VOX interoperability), slice export, optional retro rendering/ambient occlusion/baked lighting controls, GIF preview, generic 3D import/voxelization and 3D-to-3D editing, reusable part/material/clip libraries, additional rig templates and visual-state tools for mechanical/interactive/destructible props, raster-only/projectile/effect/decal pipelines, separate lighting/shadow passes, weighted binding only if needed, limited Blender-compatible import/round-trip investigation, optional agent/MCP automation and additional game formats. Advanced scene animation stays in Blender. |

Do not build a map, tileset, terrain or level editor beyond disposable validation fixtures. No game physics, real-time cloth, destructible simulation or logic authoring. No custom advanced animation engine/easing/automation system, particle simulator/editor, cinematic scene sequencing, complex shader graphs, full mesh modelling or comprehensive 2D illustration suite. Basic assets/rigs/clips/state animation remain required as specified; Blender handles scene animation. The SpriteStack-inspired suite is a staged functional benchmark, not a new M1 gate. Don't require a trained pose/segmentation model, automatic arbitrary single-image 3D, proprietary art, complete generative redraw, endless skeleton variants, general game engine, native app, GPU path tracer or remote services. The locked architecture is two engine families from M1, not ten exporters in the same sprint. M2 is the full public demonstration, not a reason to skip core/reconstruction proof. If target formats turn out impractical, isolate failure with evidence, propose alternatives for user review instead of quietly accepting Doom-only completion.

## 10. Instructions to the implementing Codex agent

Before implementing, inspect local project and tests, ask only for missing decisions that block an action. Use the handoff as the design source; keep locked goals but treat the technical proposed defaults as subject to measured evidence. Do not replace the whole working app, publish, push to upstream, or alter user assets. Work in a separate local feature branch if authorized; avoid destructive Git operations. Obtain approval before any potentially paid generation or dependency action requiring network/permissions.

**First Codex response should contain only a concise audit/implementation plan** with:
1. Existing v1 browser and CLI paths to preserve.
2. Froxel pinned module dependency map and specific extraction feasibility experiment.
3. Clear boundary between upstream reusable code, adapters, and new core/UI features.
4. Precise M1 fixture, both target runtime smokes, cross-engine profile/adapter contract, JSON-only extension test and pass/fail criteria.
5. Exact M2 demo asset acquisition/provenance plan, no proprietary assets, nine bundled project IDs plus raw inputs, static Pages-ready/offline plan.
6. SpriteStack-inspired functional capability matrix, independent UI and licensed-code boundaries, staged editing/rendering priorities, and how the minimal rig/clip tools remain separate from Blender's advanced animation work. No expansion of M1 gates.
7. Blockers, measured risks, and what needs user confirmation.

Then implement M0 and M1 incrementally after authorization. Deliver runnable browser build + fixture, test commands/results including untested targets, screenshots/contact sheet, third-party notices, short implementation change notes, and next concrete action. Distinguish documentation verification from source inspection, compiled code, browser execution and in-game testing. Do not claim that reconstruction, identity propagation, WASM, or official playability works before you have actually proved it.

**North-star test:** open the public static editor, choose the prepared original modular character and change the head, armour palette and equipment or edit one single visible pixel in a posed view. All other renders of that canonical cell reflect the edit. Without AI or new model construction, export a Doom-compatible horizontal character, an elevated layer-aware FLARE character and a rigged GLB from the same document. Add a generic export profile with different angles, pitch and resolution using JSON alone. Reload original raw references separately and repeat reconstruction and assisted rig validation. Then ship the nine redistributable demos, both native open-family smoke reports and documented private commercial compatibility boundaries. **Neither Doom nor FLARE is the canonical format; the asset factory is the product.**
