# Reconstruction variants and scene assembly

**Approved direction · planned.** Both **Duplicate** and **Linked Duplicate** are approved for scene objects. The existing [Duplicate workspace](../../../prototypes/workspace/README.md#set-up-a-workspace) copies a UI layout and leaves the model shared. The [workspace roadmap](MILESTONES.md#workspace-work-before-the-ux-atlas) puts independent scoring first. Today [Save setup](../../../prototypes/workspace/README.md#auto-align-and-fusion) and the editable voxel project are separate files. Reopening an edited object’s reconstruction inside the project is part of the work below.

## 1F · Reconstruction library

An artist can keep several interpretations of one sprite in a project. They can reopen the settings behind any result, change one parameter and keep both results. Design the references and stable IDs together with [scene ownership](#2a--scene-ownership). The library can retain several results before 2C puts them on screen together.

| Record | What the project preserves |
| --- | --- |
| Source | Original pixels, frame identities, provenance and content fingerprints. Store shared source data once. A changed image creates a new revision. |
| Profile | Reusable solver and colour settings. Editing a preset leaves earlier results reproducible. |
| Recipe | The exact source revision, cuts, pose, directions, pivots, landmarks, registration offsets, masks, slices, resolved profile settings and solver version for one run. |
| Result | Generated voxel baseline, palette and available score breakdown tied to that recipe. Keep the baseline even when a later solver version becomes available. |
| Variant | One editable geometry asset referencing a saved result. It owns the additions, deletions and repaints against that baseline. Multiple scene objects can reference the same variant. |

Save and reopen the whole relationship. Check the combined storage cost of sources, results and overrides before retaining candidates. The [storage and palette choices](DESIGN_REVIEW.md#decisions-to-make-during-design) are still open. If a linked source is unavailable, keep the voxels editable and identify the missing input. Verify a replacement against the recorded fingerprint before reprocessing. A deliberate source change starts a new recipe.

## 1G · Auto Solve

Reuse [1E scoring](RECONSTRUCTION_REFERENCES.md#1e--independent-comparisons) so manual and automatic candidates can be compared on the same terms. Let the artist lock any setting, view or registration point. Show the search bounds and evaluation budget before starting.

- **Quick** tries a small set of presets. **Thorough** refines promising candidates. **Exhaustive** enumerates the finite combinations of the selected methods, ranges and step sizes. Display the combination count first.
- Run in the background. Show progress, elapsed time, estimated time remaining, candidates evaluated and current best. Support pause, resume, cancel and keeping the best so far. Make detailed output available in a separate Solver Log window and expose the same actions in Command Line.
- Rank distinct candidates by overall fit, silhouette, detail, continuity, colour and voxel economy. Show raw counts, score components and weights. Collapse identical results. Reserve independent views for final evaluation, excluding mirrors and repeated artwork from that set. Never tune against the reserved views. For a single billboard, mark independent accuracy as unavailable.
- Compare candidates side by side with linked cameras that can be unlocked. Keep one, several or all retained candidates, reopen any recipe for refinement and optionally place selected results in a group once 2C is available. A search must leave the active model untouched until the artist chooses a result.

## 2A · Scene ownership

A scene contains nested groups and objects with persistent IDs. Each has a local transform and pivot relative to its parent or the scene root. A voxel object is an instance of a geometry asset. Hand-built geometry can exist without a recipe. Different objects can occupy the same world coordinate. [2B sparse storage](SPARSE_WORKSPACE.md) must preserve both through selection, visibility changes, save and undo.

Picking must identify the visible instance, geometry asset, part when present, stable cell and revision. Moving an object changes its placement while retaining local cell identity. After a split, merge or regeneration, remap surviving identities where possible and invalidate stale picks. The same rule supports [posed edits in M1](../SPRITEJANK_2_0_CODEX_HANDOFF.md#5-persistent-edits-crucial-technical-contract).

Preserve the palette binding of each result. Slot 1 in a canopy can mean green while slot 1 in the trunk means brown. Per-cell paint follows the geometry link. Editing a palette definition is a separate operation whose scope must be visible. Preview any colour remapping required by a merge or export.

Use named anchors such as `ground` or `weapon.grip` for alignment and snapping. Allow corresponding 2D landmarks in several views to define an object-local anchor. The shared 3D cursor remains independently placeable.

| Artist action | Result |
| --- | --- |
| **Create variant** | Generate a clean sibling from the reopened recipe with a new baseline and independent edits. |
| **Duplicate** | Create a new object and independent geometry, including all current edits. Keep the original recipe and baseline references when available. Later voxel edits stay local to the copy. |
| **Linked Duplicate** | Create a new object referencing the same geometry and edits. Moving, rotating or hiding one instance leaves the placement and visibility of its peers unchanged. |
| **Make Independent** | Detach this instance with its current geometry, edits and recipe lineage intact. Other instances retain their link. |

## 2C · Assembly and editing

The Outliner supports nesting, renaming, reparenting, selecting contents, hiding, revealing, isolating and locking. Artists can move, rotate, extrude and edit pieces in the viewports. Overlap preserves ownership until the artist explicitly merges objects. Preview conflicting colours before merging and make the operation undoable.

Double-click a generated object in the Outliner, even after hand editing it, to open its source and saved recipe. Compare the original generation, current edits and proposed result in isolation. **Create variant** is the default. It keeps the original intact and places the new sibling under the same parent with matching placement, pivot and anchors.

- **Reprocess in place** previews either clean regeneration or preservation of compatible overrides and protected regions. Flag conflicts when bounds, scale, pivot or registration changes. Require an explicit resolution before applying. Show affected linked copies and offer **Make Independent** first.
- **Restore generated** returns to the saved baseline. **Bake** makes the current appearance ordinary editable geometry. Confirm discarding edits or detaching a recipe.
- Cancel leaves the scene unchanged. Applying a result is one undoable operation, including any change to links.

## Acceptance · One tree from one billboard

1. Import one tree sprite. Keep a narrow trunk and a fuller canopy from two recipes using the same source. Use different colours at the same palette slot. Verify both colours survive placement and neither result claims independent depth accuracy.
2. Group both objects, align their anchors and overlap them. Extrude a branch from the trunk and paint its tip. Hide and reveal each piece to verify the hidden voxels survived.
3. Use **Linked Duplicate** twice on the canopy. Move and rotate one copy and paint the other. Check that all three share paint and retain their own transforms. Use **Make Independent** on one copy and verify its next edit stays local.
4. Save, close and reopen. Check the canopy links and detached copy. Double-click the edited trunk, adjust the settings and use **Create variant**. The clean sibling aligns with the trunk and omits the hand-built branch. The original retains it.
5. Undo and redo creation. **Duplicate** the edited trunk. Its copy includes the painted tip. Erase the tip on the copy and confirm it survives on the original. Save, reopen and verify the original and the duplicate still reference the same recipe with independent edits.
6. Preview a conflicting regeneration, cancel and check the original again. For a linked source file, reopen with the file missing, edit the voxels, then relink the matching source and reproduce the saved setup.
