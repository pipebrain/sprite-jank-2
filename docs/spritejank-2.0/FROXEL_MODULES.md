# Froxel source map for M1

Reviewed [Froxel 0.8.0 at dfefdb6](https://github.com/theromis/Froxel/tree/dfefdb6490011fe324f4585aac5e7e176ee4b982) on 2026-12-20 UTC. Paths below refer to that revision. The [browser spike](FROXEL_SPIKE.md) established parity for the registered row-mask reconstruction subset. The other rows describe source findings and proposed work. Froxel code is MIT licensed. See the [dependency inventory](../../prototypes/froxel-wasm/evidence/dependencies.tsv) for the separate crate licenses.

**For [M1 Gate 2](planning/MILESTONES.md#m1--first-vertical-slice-7), evaluate part splitting and joint measurement first.** Both algorithms can work on integer coordinates without a running editor. Froxel defines `Cell` as `(i32, i32, i32)` in `src/state/mod.rs:13`. Keep a separate mapping from each input cell to its stable SpriteJank ID. Sort returned assignments by coordinate before comparing them.

## Candidate code and boundaries

| M1 task | Froxel implementation under `src/` | Dependencies, limits and adaptation |
| --- | --- | --- |
| Reconstruct registered masks | `tools/silhouette.rs:202–281,366–464,603–899`, `remote/silhouette.rs:23–198`, `state/files.rs:585–591` | **WASM pass.** The [adapted kernel](../../prototypes/froxel-wasm/src/hull.rs) uses integer palette slots and one cell per pixel. All 60 native cases matched. Keep files, IDs, document writes and undo in the host. |
| Crop reference views | `tools/sheet_measure.rs:157` and `tools/pixelate.rs:356` | `measure_sheet` takes a mask and row-major luminance, keeps up to 32 regions and names views automatically only for a 2×2 layout. Label front, side and top explicitly. Optional pixelation shares a palette across 1–6 views, with up to 32 colours and 512 cells per grid side. `sheet.rs` serves contact sheets. |
| Correct a misaligned view | `tools/fit.rs:1098` and `silhouette.rs:138` | Fit needs an existing object. The seeded solver takes 1–6 views, reads fixed context for occlusion and reports before/after scores. Its dependencies include mask alignment, depth calibration and the RNG from `tools/debris.rs`. Use explicit registration for the shifted-mask test so auto-fit cannot hide drift. |
| Optional refinement | `tools/optimize.rs:1622` | The CPU path takes colour, depth and palette helpers. Leave the optional semantic scorer disabled. Box limits are 2 million cells for optimisation and 4 million for fit, each with up to 64 iterations. Measure memory before adopting either limit. Manual correction is sufficient for M1. |
| Assign colour | `tools/paint_views.rs:349` and `tools/project.rs:195` | Multi-view paint checks first-visible cells, weights views by surface normal and uses `colors` and `Shades`. The latter wraps a 256-slot material palette in `tools/cavity.rs:123`. Prefer explicit slots 1–255 and map them to per-part materials. Single-view projection can repaint multiple cells along a ray. Use it only for deliberate surface painting. |
| Split parts | `tools/rig_split.rs:146` | Standard collections and `Cell`. Up to 64 parts, 64 seed points each, 6 or 26 neighbours. Geodesic assignment falls back to Euclidean distance on disconnected cells and can relax all cutting planes. Report `unreached` and check plane violations. Keep labels and seed positions. The wrapper in `remote/edit.rs:1164` can clear same-name objects and remove the source. |
| Suggest pivots | `state/joints.rs:101` | Extract `joint_between` and its helpers with two sets of world cells. It measures overlap, then touching faces, then nearby surface pairs. Preserve fractional pivots, method and gap for artist review. The Session wrapper skips empty ancestors. `tools/joints.rs` handles stone patterns. |
| Sample a rigid walk | `rig.rs:207,772,969` and `sprites.rs:225` | `glam` 0.29.3 and standard collections. Keep bind transforms, rest turns and sampled pose distinct. Validate track targets before sampling because `clip_pose` skips unknown bones. Explicitly bind equipment since `joint_or_root` defaults an unbound part to the first root. |
| Render both projections | `sprites.rs:256,439` and `preview.rs:487` | The planner spaces 1–32 angles uniformly and caps a sheet at 2,048 frames and 8,192 px per side. Use profile-defined angles and sample times. Compute scale and ground pivot across all poses once per projection, then reuse them for each layer. Supply poses read-only. Froxel temporarily changes `Session.pose` and substitutes a background on any render error. Strict exports must surface those errors. |
| Export rigged GLB | `export/mod.rs:325,557,1081,1558` and `rig.rs:1056` | The encoder depends on Session, mesh construction, JSON and optional PNG textures. Use its rigid weights, inverse bind matrices and clip channels as references for an in-memory writer. Convert vectors to `(x, z, -y)` and transform rotations consistently. Keep file storage outside the browser core. |

## Persistent edits need cell IDs from the colour rasterizer

Froxel already maps a world ray into a posed object's local grid in `state/objects.rs:695–739`. Its viewport picker ranks voxel hits across objects by distance to cell centres (`state/pick.rs:209`). The CPU preview instead resolves triangle depth at sample centres (`preview.rs:945–988`). The two methods can disagree near overlaps. The preview's returned `Frame` omits depth and cell IDs, and `mesh.rs:15` has no source ID on a vertex.

Write the stable part, cell and material IDs alongside depth whenever a triangle wins that same raster test. In an off-axis walk pose, edit the visible forearm marker, verify the occluded part is untouched, then undo and repeat after reload. Compare independently rendered gear against the flattened frame at the same pivot and time.

## Upstream tests to compare against

The 32 upstream tests in `tests/silhouette.rs` passed on macOS. The following additional files were inspected, with execution pending. Paths are relative to Froxel's `tests/`.

- `sheet_measure.rs`, `pixelate.rs`, `depth.rs`, `optimize.rs`, `paint_views.rs` cover incorrect view dimensions, thin details, depth targets, connectivity and hidden cells.
- `rig_split.rs`, `joints.rs`, `rig.rs` cover the U-shaped arm gap, joint snapping, cycles and parent transforms. Add a disconnected accessory and verify every source ID survives the split.
- `sprites.rs`, `preview.rs`, `export.rs` cover shared pivots, empty scenes and animation channels. Independently load the M1 GLB at two sample times.
