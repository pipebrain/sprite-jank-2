# Reconstruction references for 1C–1E

**Design notes.** Milestone 1A prepares sprite frames. Downstream reconstruction needs each frame's source rectangle, scale, pivot, pose and viewing angle. Keep these editable and preserve the original pixels. A time sequence, a turnaround and a stack of spatial slices have different meanings. Ask the artist to confirm the grouping before combining them.

## 1C · Baselines

The [Sprite Processor](../../../prototypes/workspace/README.md#reconstruct-voxels) runs both candidates in a CPU worker. The [generalized hull](../../../prototypes/workspace/reconstruct.js) keeps the [Froxel intersection and nearest-surface rule](../../../prototypes/froxel-wasm/src/hull.rs) and supports oblique and elevated cameras. It clips the solve to the registered subject bounds, up to 128³. The [original WASM bridge](../../../prototypes/froxel-wasm/src/lib.rs) remains a separate reference with a 100,000-position limit. [Inflate](../../../prototypes/workspace/inflate.js) computes exact distances to empty pixels, including an outer transparent border. It uses an elliptical depth profile with at least one occupied cell along each foreground ray.

The [verification script](../../../prototypes/workspace/qa/verify-reconstruction.mjs) compares both methods against the same sampled views. These are input silhouette intersection-over-union scores. Inflate depth was 16. FLARE uses an estimated 30° elevation.

| Pose | Included views | Grid limit | Hull voxels | Hull fit | Inflate fit |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kestrel | 3 | 64 | 8,321 | 100.0% | 89.9% |
| Freedoom 0.13.0 Phase 2 SKELA | 8 | 128 | 18,391 | 70.8% | 61.0% |
| FLARE 1.15 skeleton mage boss run 01, front primary | 8 | 64 | 2,633 | 90.5% | 17.3% |
| FLARE 1.15 male dagger run 01, W primary | 7 | 64 | 31 | 34.1% | 4.9% |

An independent search over the full registered crop volume verified Kestrel and SKELA occupancy and reprojected mask counts. Kestrel's perfect input fit still leaves [84.20% volume overlap](MILESTONES.md) with known geometry. The dagger's NW frame was empty at cutoff 128. The other seven views agree poorly, illustrating how strict carving can erase thin parts. Inspect the model and per-view misses before choosing a candidate. Future independent camera tests belong to 1E.

### Related work
- [GazPrash's voxelizer at 65ccdf7](https://github.com/GazPrash/2d-to-3d-voxelizer/tree/65ccdf72b564567925a7ff3557960f08b4daed54) offers a useful single-image baseline. Its [processor](https://github.com/GazPrash/2d-to-3d-voxelizer/blob/65ccdf72b564567925a7ff3557960f08b4daed54/backend/processor.go#L94-L182) computes distance to transparent pixels along two axes. [Thickness controls](https://github.com/GazPrash/2d-to-3d-voxelizer/blob/65ccdf72b564567925a7ff3557960f08b4daed54/backend/processor.go#L282-L341) shape the depth profile. Its [generator](https://github.com/GazPrash/2d-to-3d-voxelizer/blob/65ccdf72b564567925a7ff3557960f08b4daed54/backend/generator.go#L168-L194) also clips against side and top/bottom masks in fixed layouts. SpriteJank’s [1D fusion](#1d--interactive-fusion) combines multiple fields in its own worker. Retain the [MIT notice](https://github.com/GazPrash/2d-to-3d-voxelizer/blob/65ccdf72b564567925a7ff3557960f08b4daed54/LICENSE) if incorporating code.

## 1D · Interactive fusion

Use voxel units and a negative-inside convention throughout. Threshold once at `D ≤ 0`. Blended fields may lose exact distance magnitudes, so test their zero crossings.

| Control | Implemented behaviour |
| --- | --- |
| Hull and corner softness | Project each voxel into each calibrated view. Intersect the signed silhouette fields with `max`. For smooth intersection use `-smin(-a, -b, k)`. Smooth minimum itself gives union. At zero softness use the exact operation. |
| Inflation mix α | Build a thickness profile from silhouette distance. Interpolate from the hull to that field. Keep α = 0 as the strict reference when other controls are off. |
| Relief gain β | Apply optional masked luminance relief in voxel units near the surface. Default to zero because painted highlights can represent light. Test preservation of isolated pixels and thin weapons. |
| Slice override γ | Blend only where an authored section exists. At full strength enforce both filled and explicitly empty cells, including holes. Leave unprovided layers unconstrained. Apply protected artist edits last. |
| Colour | After geometry, rank visible views by outward field gradient dotted with the direction toward each camera. Reject hidden candidates via per-view depth buffers. Default to the winning palette slot, support optional blending and flag unseen surfaces. Give interior cells a deterministic fallback when edits expose them. |

The [worker](../../../prototypes/workspace/sheet-worker.js) prepares exact distance fields once per registration. A [fixed lattice](../../../prototypes/workspace/fusion.js) preserves the 1C hull's sampling phase and leaves room for inflation and relief within the grid limit. The inflation plane passes through the centre of the registered bounds in depth. This matters when a pivot is on the character but the pixels describe a held item. The primary view supplies both the inflation silhouette and relief brightness. The two strongest silhouette constraints determine softness so reordering cameras cannot repeatedly erode a corner. The cached fields occupy 13 bytes per lattice position. Slider changes reuse these fields and coalesce while a job runs.

[Auto align](../../../prototypes/workspace/auto-align.js) scores whole-pixel translations by strict silhouette overlap. Level turntables use a packed column search at the requested resolution. Elevated or vertical views use a search grid up to 40 per side and verify each proposal at full requested resolution. The primary, mirrored and reused images stay fixed. Only improved scores change the setup. This is a local search over translation. It does not infer direction, camera elevation, scale, pose or a unique 3D shape.

The [slice editor](../../../prototypes/workspace/fusion-controls.jsx) authors one XY mask per marked Z layer. Untouched, filled, empty, pinned solid and pinned empty are separate states. Tests cover exact holes and fills, clearing sections, pinning at zero strength, setup migration and the full 128-layer file. [Colour projection](../../../prototypes/workspace/fusion-colour.js) rejects occluded samples, ranks the others by field gradient and retains original indices in crisp mode. The preview counts unobserved surface cells. Swatches propagate through occupied neighbours to hidden and interior cells, with a deterministic fallback for disconnected islands.

### 1D measurements

Apple M2, headless Chromium 159.0.8154.110, offline standalone build. The [preview probe](../../../prototypes/workspace/qa/measure-fusion.mjs) uses two perpendicular circular masks with inflation depth equal to the grid limit. It measures 12 changes after two warmups. Times are milliseconds. Preparation is the initial worker cost. Other columns give medians. Canvas and next frame start at the slider input event and include transfer, surface extraction and drawing. The next animation frame approximates presentation.

| Grid | Preparation | Fields | Visibility | Colour and packing | Input to canvas | Input to next frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 64³ | 17.2 | 1.7 | 2.9 | 5.35 | 18.05 | 29.2 |
| 128³ | 64.9 | 10.55 | 23.75 | 39.25 | 102.15 | 103.1 |

The larger case occupied 1.12–1.33 million cells. In separate local tests two five-view character sheets at limit 128 took 29.5 and 61.6 ms median to the next frame. Auto alignment improved their hull fit from 86.1% to 94.1% and 91.6% to 94.9%. The [release checker](../../../prototypes/workspace/qa/verify-reconstruction.mjs) compares every neutral position and the projected masks to 1C, round-trips a mixed result and checks that returning to neutral restores the same packed cells. Additional spot checks covered the first complete unmirrored poses of CHEX3 BOSS, DOOM CYBR, DOOM2 SKEL, HERETIC KNIG and HEXEN CENT. This leaves the independent views and community model comparisons in 1E.

The [jump flooding probe](../../../prototypes/workspace/qa/compare-distances.mjs) simulated [jump flooding](https://www.comp.nus.edu.sg/~tants/jfa.html) on the CPU. Eight of 64,576 distances differed from the exact transform, by up to 0.456 voxel. All signs agreed at the source samples. Interpolating distances can still move a surface. The editor uses the exact transform.

The [isolated scalar benchmark](../../../prototypes/workspace/qa/compare-field-backends.mjs) tested [WebGPU compute](https://developer.mozilla.org/en-US/docs/Web/API/GPUComputePassEncoder) and [WebGL2 layer rendering](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/framebufferTextureLayer) against the same CPU mix, softness, relief and threshold fixture. Both hardware adapters matched all output bits in five timed repetitions after warmup. The table gives median synchronized wall times in milliseconds for synthetic fields already computed, with 16 input and 4 output bytes per voxel.

| Grid | CPU mix | WebGL2 upload / mix / read | WebGPU upload / mix / read |
| --- | ---: | ---: | ---: |
| 64³ | 1.3 | 2.1 / 4.0 / 4.3 | 0.3 / 0.5 / 0.5 |
| 128³ | 9.8 | 6.4 / 6.5 / 11.1 | 7.0 / 1.0 / 1.5 |

The shipping preview uses the CPU worker. Keeping data resident on WebGPU could accelerate mixing, but the larger costs in this run are visibility, colour and presentation. GPU distance preparation, colour and end-to-end GPU rendering remain untested. Physical mobile devices and other browser engines also need measurement.

## 1E · Independent comparisons

Establish a repeatable score for both manual reconstruction and [1G Auto Solve](VARIANTS.md#1g--auto-solve). Keep final evaluation views out of parameter selection and candidate ranking. The [2D game test matrix](GAME_TEST_MATRIX.md) tracks additional community packs, local inputs and later regression cases.

For a repeatable baseline, run a known-volume fixture and a case with views withheld before registration. Save the source identities, pose, cameras, fitting set and evaluation set with the recipe. Check that changing an evaluation image can change the final score without changing the solve or its ranking. No independent angle means the score is unavailable.

Run matched community comparisons when both sources exist. Record missing pairs as blocked in [2D](GAME_TEST_MATRIX.md#existing-queue) and continue with the reproducible baseline. Keep their status visible until tested.

The release listings below were checked. Archives, internal voxel formats, game data and runtime compatibility remain unverified. Both listings mark the packs proprietary. Keep comparisons local and exclude game and mod assets from source control and public builds.

- [Voxel Doom II 2.1](https://www.moddb.com/mods/voxel-doom-ii/addons/voxel-doomii-v2-1) lists `voxel_doomII_v2_1.zip` containing a PK3 and specifies GZDoom 4.10 or later for playback. Pair the mod with the corresponding original Doom sprites from a local IWAD. Freedoom artwork is a separate test set.
- [Voxel Duke 3D](https://www.moddb.com/mods/voxel-duke-nukem-3d/addons/voxel-duke-3d) lists `voxel_duke3d.zip` for EDuke32 covering the first three episodes. Use the matching local Duke game data, including `DUKE3D.GRP`, when testing this set. See [EDuke32's setup guide](https://wiki.eduke32.com/wiki/Installation_and_Configuration).

Record the source version, file hash, frame mapping, pivot, scale, pose and camera. Fit same-pose views and reserve independent angles for scoring. Exclude mirrored duplicates and substitutes from the independent set. Report missing and excess pixels, silhouette overlap and visible colour disagreement on those angles. Treat community models as alternative artist interpretations. Reserve claims about recovered 3D occupancy for fixtures with known original geometry such as [Kestrel](../../../prototypes/gate1/README.md#what-the-scores-measure).
