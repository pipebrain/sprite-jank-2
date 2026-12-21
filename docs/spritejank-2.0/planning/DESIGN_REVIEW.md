# SpriteJank design review

**No unanswered approval blocks workspace 1E.** Both object duplication modes are approved. They are planned for 2C. The current editor can duplicate a workspace layout. It still edits one voxel project at a time.

Reviewed the working tree based on `61d652f` including the local 1A–1D work. This review describes the checkout, without making a claim about the current Pages deployment.

## Which document answers which question

| Question | Reference |
| --- | --- |
| What must the product eventually do? | The preserved [revision 3 handoff](../SPRITEJANK_2_0_CODEX_HANDOFF.md#1-decision-register) sets the product boundaries. It distinguishes requirements, suggested defaults and deferred topics. The root [v1 handoff](../../../HANDOFF.md) describes the earlier Web Studio. |
| What comes next? | The [milestone tracker](MILESTONES.md) records the current sequence and completion status. The workspace sequence and product acceptance gates use different numbering. |
| What can an artist use today? | The [workspace guide](../../../prototypes/workspace/README.md) describes this editor. The [Kestrel](../../../prototypes/gate1/README.md) and [Beacon Courier](../../../prototypes/gate0/README.md) guides cover separate builds. |
| What has been approved for implementation? | The [reconstruction and assembly plan](VARIANTS.md), [sparse workspace plan](SPARSE_WORKSPACE.md) and [game matrix](GAME_TEST_MATRIX.md) describe planned behaviour and tests. Proposed thresholds and unresolved choices remain subject to measurement. |

## Findings and resolutions

| Area | Resolution |
| --- | --- |
| Project and source files | [File → Save](../../../prototypes/workspace/README.md#what-persists) preserves editable voxels. Retain the original sheets, cuts and solver setup to repeat a solve today. The 1F library will bind those records to each result. Kestrel snapshots and v1 sprite ZIPs have different formats. |
| Duplication | [Duplicate](VARIANTS.md#2a--scene-ownership) copies current edits into independent geometry. **Linked Duplicate** shares geometry and edits with independent placement. **Make Independent** keeps the current state while severing the link. **Create variant** reruns the saved recipe without inheriting the original’s voxel overrides. The tree exercise checks these differences after reopening. |
| Picking and cameras | The selected viewport receives camera commands. The viewport under the pointer positions the shared ghost. The placed cursor, tool, edit slice and selection are shared. Camera state and grid visibility are local. Object placement must preserve stable cell identities for later posed editing. |
| View controls | The [current cameras](../../../prototypes/gate1/viewport.js) use orthographic projection, including Orbit. Inventory the proposed projection, shading and X-ray controls separately in the UX atlas. [Select through](../../../prototypes/workspace/README.md#select-precisely) affects selection, while dashed ghosts indicate occlusion. Neither provides a full X-ray view. |
| Size limits | The current [grid](../../../prototypes/workspace/project-file.js) starts at 128³ and permits 512 per axis within 2,097,152 total cells. The [solver](../../../prototypes/workspace/README.md#reconstruct-voxels) uses 8–128 per side. [PNG output](../../../prototypes/workspace/README.md#export-a-sprite) permits 2,048 pixels per side. The planned 512³ default changes workspace storage. Solver, guide, sprite sheet, render and target format limits stay separate. |
| Reconstruction evidence | The [1C and 1D checks](RECONSTRUCTION_REFERENCES.md) establish input fit and solver behaviour. 1E measures unseen views and known geometry separately. An Auto Solve candidate can rank highly on a single image while its depth remains uncertain. |
| Games and milestones | [2D](GAME_TEST_MATRIX.md) tracks input and reconstruction coverage per edition. Native adapters need independent runtime evidence. Gate 0 proved packaging with Beacon Courier. M1 Gates 2–5 still require rigging, persistent posed edits and export of the same reconstructed Kestrel revision to Doom and FLARE. M2 requires nine distributable projects. |
| Publication | [The inherited workflow](../../../.github/workflows/pages.yml) targets the v1 studio when triggered on `main`. Verify the intended artifact and publishing configuration before a main-branch push or manual deployment. No release change is part of this review. |

## Decisions to make during design

These questions concern future implementation. None requires repeating an earlier approval.

| When | Decision | Test that should guide it |
| --- | --- | --- |
| 1F | When should a project embed a source, and when should it link to a local file? | Save several variants from one large sheet near the current 80 MiB limit. Reopen offline, move the sheet, relink by fingerprint and verify the hand edits survive. A standalone project must disclose any external dependency before saving. |
| 1G | What search budgets and ranking weights should ship? | Compare distinct results using the 1E fixtures. Show individual scores and verify that a reserved image cannot affect candidate ranking. |
| 2A–2C | How should palette sharing and remapping appear to the artist? | Combine results with conflicting slot numbers and more than 256 distinct colours. Preserve each source binding and preview lossy conversions before applying them. |
| 2C | What happens when a locked object shares geometry with an editable one, or two visible cells coincide? | Test shared edits, picking, colour at export and undo with overlapping linked objects. The artist must see the affected scope before applying an edit. |

The [later product decisions](../SPRITEJANK_2_0_CODEX_HANDOFF.md#not-yet-decided--explicitly-excluded-from-first-slice) include mesh import fidelity, optional skinning, lighting, motion retargeting and embedded playtesting. The UX atlas will inform interface choices. Keep MCP for a tested build after version review. Before reusing legacy branding or shipping demo art, resolve the [recorded source and credit gaps](../PROVENANCE.md).

## Checks and limits

- Compared the handoff with the committed copy. Verified all 43 [pinned files](provenance.json) and the Phase 2 palette extraction. This checks file identity only.
- Ran the [documented Node suites](../../../prototypes/workspace/README.md#build-and-check). All 178 tests passed across the frame contract, Gate 1 and workspace.
- Repeated the [release inventory](../../../prototypes/workspace/README.md#local-release-verification) and [reconstruction checks](../../../prototypes/workspace/README.md#check-reconstruction-locally). The two Freedoom phases yielded 2,765 views combined. FLARE yielded 70,897 frame slots. The four reported hull and inflation baselines matched at the documented precision.
- Enumerated the [five supplied WADs](GAME_TEST_MATRIX.md#baselines-to-rerun) with [listDoom and readDoom](../../../prototypes/workspace/doom-import.js). The audit found 820 of 821 families readable. The [subsequent Chex and Duke import checks](../../../prototypes/workspace/README.md#local-release-verification) confirmed all 821 after adding support for the indexed PNG in `GOR1D0`.
- The audit did not repeat browser interaction, physical device or native game playback tests. Earlier evidence remains scoped to its recorded builds. External links and live deployment status were outside this local review.
