# Sparse voxel storage and the 512³ workspace

**Status — planned for 2B.** The current editor creates 128³ empty projects. Use the [2A scene ownership model](VARIANTS.md#2a--scene-ownership) and verify the 512³ workspace before the [UX atlas](MILESTONES.md#workspace-work-before-the-ux-atlas). The chunk layout and performance targets below are proposals to test during implementation.

## What artists should experience

- **File → New → Empty** opens a 512 × 512 × 512 workspace. The cursor starts at (256, 256, 256). Add works immediately. The camera starts close enough to see and place a single voxel.
- Any supported PNG up to 512 × 512 fits Front, Side or Top at one voxel per pixel. Importing a guide into a default workspace requires no resize decision. It preserves the current palette, voxel coordinates and existing guides on other planes.
- The **workspace** determines legal coordinates, the **model bounds** enclose occupied voxels, and the **camera** controls what fits on screen. Painting near an edge, erasing a layer or importing a guide never reindexes the model or moves the cursor.
- Keep the startup SJ2 Cube in its 24³ project, Kestrel reconstruction at 32 × 20 × 48, and existing files at their saved sizes. Keep Custom dimensions and the existing grow or start-new choices when a guide exceeds a smaller project.

## Why the change needs more than a new default

The current 128³ grid consumes the full 2,097,152-cell budget. A 512³ workspace has 134,217,728 possible positions. The editor currently allocates a lookup for every position and a padded copy per viewport. At 512³ those five arrays alone would require about 646 MiB in Four views, or 1.26 GiB with the full Doom palette. These are estimates.

The [project file](../../../prototypes/workspace/project-file.js) already stores base voxels and edit overrides as lists. The large allocations occur when the editor validates, edits, displays and exports those lists. Keep the current size guard in production until every path below is ready.

## Implementation sequence

### 1. Establish a reference and build the voxel index

- [ ] Capture deterministic edit sequences, final voxel lists, camera picks and exact and shaded PNG pixels from the current build. Record timing and memory for empty, compact, scattered and densely painted 128³ scenes with one and four views.
- [ ] Give each geometry asset a local sparse index with explicit dimensions, lookup, occupied count, occupied bounds, ordered iteration, region queries and atomic patches. Scene objects reference assets and place them with transforms. Use a scene index for spatial queries without merging overlapping objects. Run the single-object case alongside the existing implementation in tests. A missing position reads as empty without allocating storage.
- [ ] Start with 16³ chunks. Use compact local coordinate and slot pairs for lightly populated chunks. Promote busy chunks to typed arrays at a measured threshold. Slot 0 is empty and slot 256 is paintable. Reclaim empty chunks and update bounds when an outer voxel disappears.
- [ ] Exercise chunk seams, odd dimensions and one voxel in each of 32³ chunks. Allocating a full 16³ array for every touched chunk would use 256 MiB for just 32,768 scattered voxels with slot 256.

### 2. Move editing, history and files onto the index

- [ ] Replace full-volume lookups in [model edits](../../../prototypes/gate1/model.js) and [workspace editing](../../../prototypes/workspace/editing.jsx). Share unchanged chunks across the 64 history steps. Preserve base colours, deletion overrides, palette remapping, single-step strokes, undo, redo and no-op behaviour.
- [ ] Validate coordinates and duplicates within each asset, then validate scene references, transforms, palette slots and resource budgets before activation. Allow different objects at the same world coordinate. Count shared geometry once for storage and measure placed instances separately for rendering. Remove volume-sized scratch buffers from load, save, autosave and recovery. Read v1 snapshots and v2 projects as single-object scenes, including guide RGBA and offsets. Document that older builds reject files over their volume limit.
- [ ] Separate axis limits from resource limits. For the first tests, budget 2,097,152 each for live voxels, base entries and edit overrides across distinct assets in the project. Count a linked asset once and include a detached copy in the budget before committing it. Retain the 80 MiB file cap, the separate 2,097,152-pixel palette extraction budget, 4 MiB per reference PNG and 2,048 pixels per exported frame side. Measure source sheets, saved recipes and retained candidate data separately. Check the full serialized size before saving and memory before accepting results. The [1F storage policy](DESIGN_REVIEW.md#decisions-to-make-during-design) needs a prototype before these budgets become release limits.
- [ ] Query intersecting occupied chunks for [box selection](../../../prototypes/workspace/voxel-tools.js). Preserve empty selection margins. Count output before allocating [scale and extrude previews](../../../prototypes/workspace/transform-geometry.js). Oversized operations must explain the limit and leave the model, selection and history untouched across pointer, keyboard, gamepad and commands.

### 3. Share geometry across views and export

- [ ] Replace per-view volume buffers in [the renderer](../../../prototypes/gate1/viewport.js) with shared occupancy and surface data. Recompute affected faces and ambient occlusion across chunk faces, edges and corners. Share the editing slice, cursor, ghost and active tool across the workspace. Each view owns its camera, grid visibility, drawing order, clipping calculations and picking buffers. Resolve hits against the [instance and geometry revision](VARIANTS.md#2a--scene-ownership). Skip shadow preparation for an empty scene.
- [ ] Make sprite export traverse occupied coordinates in the existing far-to-near order. Two voxels in opposite corners must never allocate or scan their entire bounding box. Compare exact palette and shaded output against the reference on all named views and a rolled orbit.
- [ ] Exercise the larger size in test builds only. Verify grid edges, mirrored tools, slice picking, selection handles, shadows, ghost occlusion, shared cursor and linked camera scale in all four views. Keep dense reconstruction bounded to Kestrel and individual solver grids. A 512³ scene must never imply a 512³ field allocation per variant.

### 4. Frame the artwork and enable the new default

- [ ] Separate framing from grid size in [camera navigation](../../../prototypes/workspace/navigation.js). Start an empty scene with a useful area around the cursor. Frame occupied bounds on Home, or registered guide bounds when there are only guides. Account for offsets, bottom-aligned Front and Side images and centred Top images. Keep a way to see the whole workspace. Review the current 350% zoom cap against single-voxel picking.
- [ ] Preserve linked pixels per voxel through resizing, roll, hidden tabs and Top/Bottom navigation. Keep camera framing stable during a stroke. Verify that the first guide is visible and that subsequent edits keep the artist's chosen view.
- [ ] Update [grid validation](../../../prototypes/workspace/project-file.js), [reference sizing](../../../prototypes/workspace/reference-grid.js), [new project defaults](../../../prototypes/workspace/projects.jsx), help, screenshots and tests together. Remove the volume restriction for sparse projects only after the checks below pass. Keep the sparse reader available if the default must revert to 128³.

## Acceptance before the UX atlas

Run the [workspace suite](../../../prototypes/workspace/README.md#build-and-check) on the standalone HTML and static site. Record the build, machine, browser, canvas size, palette and viewport count alongside the results.

| Case | Required result |
| --- | --- |
| Empty 512³ and repeated Clear → Undo | Zero occupied chunks when empty. No volume-sized allocations, no idle scene redraws and no retained chunks after history releases them. |
| Overlapping objects and linked branches | Use model-level fixtures in 2B and repeat through the [Outliner in 2C](VARIANTS.md#2c--assembly-and-editing). Moving or hiding one object reveals the other intact. Linked copies share geometry while keeping separate transforms. **Make Independent** isolates later edits. Undo and redo restore the links within a session. Saving and reopening preserve the resulting relationships. |
| Single voxel, seams at 15/16 and opposite corners at 0/511 | Correct faces, shading, picking, counts, selection, colour 256 and exports. Reject coordinate 512. Erasing the last voxel permits immediate drawing again. |
| Native PNG guides | Test a 36 × 87 sprite and 512 × 512 guides on all three planes. No growth prompt on the default grid. Save, recover and reopen with identical pixels and registration. |
| Existing projects and examples | Round-trip 16³, 128³ and 512 × 512 × 8 projects, the SJ2 Cube and Kestrel. Match prior edits, deletion overrides, masks, reconstruction scores and exported pixels. |
| Stress and failure | Select the whole sparse workspace, fill across seams, move, rotate, flip, scale, extrude and undo. Reject an over-budget expansion from one voxel to a solid 512³ before preview allocation. Invalid files leave the active document intact. |
| Performance | Compare the same content in 128³ and 512³ at equal on-screen scale. Record retained buffer bytes, peak memory, median and p95 edit-to-draw time, save and export time. Include scattered chunks, both palettes and Four views. |

Proposed performance targets on the same desktop browser are under 1 MiB of extra retained voxel storage for an empty 512³ versus an empty sparse 128³, and p95 under 33 ms for a single-voxel edit on the 4,096-voxel cube in Four views. Measure viewport pixels, guide textures and history separately. If the checks fail, keep the 128³ default and resolve the bottleneck before starting the atlas.
