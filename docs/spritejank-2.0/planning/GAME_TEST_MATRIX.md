# 2D · Expanded game testing

**Planned after [2C assembly](VARIANTS.md#2c--assembly-and-editing) and before the [UX atlas](MILESTONES.md#workspace-work-before-the-ux-atlas).** [1E](RECONSTRUCTION_REFERENCES.md#1e--independent-comparisons) establishes how to score a reconstruction. 2D applies those checks to a wider range of games and records where the workflow fails. File names below are acquisition and inspection targets. Verify each against the actual edition.

## Eleven additions

All eleven are awaiting local inputs. Import and reconstruction are untested. Native export for these games is outside this milestone. Prioritize cases that expose a different assumption in the editor.

| Priority | Game | Inputs to look for | First test |
| --- | --- | --- | --- |
| High | Strife | `STRIFE1.WAD` | Run the existing WAD importer. Check sprite namespaces, palette, offsets, mirrored rotations and incomplete poses. |
| High | Star Wars: Dark Forces | `SPRITES.GOB`, `DARK.GOB` | Locate WAX animations and individual FME frames. Compare direction order, shared frames, offsets and scale for one actor and one prop. |
| High | Wolfenstein 3D | `VSWAP.WL6` and edition-matched palette | Test low-resolution column sprites, transparent edges and a separately sourced palette. Measure silhouette loss on thin features. |
| High | Fallout | `MASTER.DAT`, `CRITTER.DAT` | Check six-direction FRM poses, direction shifts and per-frame offsets without inventing two extra views. |
| High | Fallout 2 | `MASTER.DAT`, `CRITTER.DAT` | Test split directional files as well as whole FRMs. Check registration across a moving sequence independently of Fallout. |
| High | Command & Conquer: Tiberian Sun | MIX archives with VXL, HVA and SHP assets | Render a single voxel vehicle at known angles and compare recovered occupancy with that exact model. Check palette and normals separately. |
| High | Command & Conquer: Red Alert 2 | Edition-matched MIX, VXL, HVA and SHP assets | Repeat the volume test on a multipart vehicle. Verify section pivots, turret alignment and animation transforms at a fixed pose. |
| Medium | PowerSlave / Exhumed (DOS) | `STUFF.DAT` | Confirm archive layout, find tiles and palette, then verify actor directions, transparency and offsets. |
| Medium | Redneck Rampage | `REDNECK.GRP` | Compare tile indexing and actor frame grouping with Duke. Test a prop and a moving actor using the game's own palette. |
| Medium | Doom 64 | Identify the edition and data container first | Verify compression, sprite decoding, palette selection and offsets before attempting a WAD comparison. Record each edition separately. |
| Later | Diablo II Classic | Classic MPQs with DCC, DC6, COF and palettes | Inspect a layered pose, including equipment alignment and draw order by frame and direction. Keep Resurrected separate. The [M3 original-art fixtures](MILESTONES.md#after-m1m2-per-handoff) remain a later investigation. |

For both Command & Conquer games, reserve camera angles before fitting. Score against original VXL geometry in a common coordinate system at the chosen HVA pose. Check SHP sprite decoding independently. A visually similar sprite and vehicle are insufficient evidence that the two represent the same geometry.

## Existing queue

Duke3D base game import has been verified. Its community pack comparison and the other inputs remain pending. Keep the base game and each expansion or scenario as separate cases.

| Game | Input | First test |
| --- | --- | --- |
| Duke Nukem 3D | `DUKE3D.GRP` | Verified 2,706 populated tiles, 62 ART animations and 64 complete poses across 10 actors. Checked all 19,239,375 sheet pixels against raw tiles. Compare matched objects with the community pack when available. |
| Blood | Classic 1.21 subset starting with `TILES000.ART` through `TILES017.ART`, `BLOOD.RFF` and `VOXEL.DAT` | Resolve palette, tile mappings and referenced voxel files. Separate original voxel references from mod replacements. Start with the relevant files before considering disc-wide data. |
| Shadow Warrior | `SW.GRP`, then `WT.GRP` and `TD.GRP` individually | Establish the base tile map, then verify each add-on's replacements, inherited assets and offsets in isolation. |
| Rise of the Triad | `DARKWAR.WAD` | Check regular and translucent patches separately. Verify transparency and alignment before scoring poses. |
| Marathon | Original scenario Shapes | Identify collections, sequences and colour tables. Verify a directional actor and a single-view object. |
| Marathon 2: Durandal | Scenario Shapes | Check frame reuse, direction order and offsets independently of Marathon. |
| Marathon Infinity | Scenario Shapes | Verify scenario-specific collections and palettes. Check that identical collection numbers stay scoped to the scenario. |

Use the [Bungie trilogy release](http://trilogyrelease.bungie.org/) and [Aleph One](https://alephone.lhowon.org/) as leads for the three scenarios. Record the actual scenario version tested.

For [1E community comparisons](RECONSTRUCTION_REFERENCES.md#1e--independent-comparisons), also consider the [Duke3D Voxel Pack](https://github.com/NightFright2k19/duke3d_voxelpack) and [HDest Voxels](https://github.com/HDest-Community/HDest-Voxels). Trace each asset to its author and version. Count Cheello models shared with Voxel Doom once. Separate add-on objects and record unmatched poses. Community interpretations can inform visual comparisons. Only a known source volume can establish 3D recovery accuracy.

## Baselines to rerun

The [1B release checks](../../../prototypes/workspace/README.md#import-game-sprites) cover Freedoom 0.13.0 Phases 1 and 2 and FLARE 1.15 Fantasycore with Empyrean Campaign. Repeat these before expanding coverage. The [Gate 0 playback evidence](../GATE_0.md) covers an original test asset in Doom and FLARE. These remain the initial native targets.

The [archive checks](../../../prototypes/workspace/qa/verify-classic-sources.mjs) reproduced the five supplied WAD inventories after fixing the PNG reader. Capture edition details and file hashes with the full 2D run. These figures measure family coverage. [1D spot checks](RECONSTRUCTION_REFERENCES.md#1d-measurements) also exercised one pose per WAD. Independent reconstruction accuracy and native export remain unverified for all five files.

| Local file | Families read / identified | Regression to check | Family sampled in 1D |
| --- | ---: | --- | --- |
| `CHEX3.WAD` | 138 / 138 | Verified all 1,353 indexed pixels, alpha and the (16, 38) `grAb` pivot in `GOR1D0` against the embedded PNG. | `BOSS` |
| `DOOM.WAD` | 111 / 111 | Preserve reflected pairs and distinguish original views from generated mirrors. | `CYBR` |
| `DOOM2.WAD` | 138 / 138 | Deduplicate identical Doom poses before scoring. | `SKEL` |
| `HERETIC.WAD` | 129 / 129 | Account separately for 10 excluded `ARTI*` inventory entries. | `KNIG` |
| `HEXEN.WAD` | 305 / 305 | Account separately for 33 excluded `ARTI*` inventory entries. | `CENT` |

## What counts as evidence

Keep commercial data, community packs, extracted frames and derived comparisons local under ignored `.local/`. Public tests use original or appropriately licensed fixtures. Adding a title here makes no commitment to ship a native adapter or include its artwork in a demo.

Record one entry per edition, archive set and test case. Include file hashes, tool revision, actor or object ID, pose, camera mapping, known omissions and a reproducible check. Track **pass**, **partial**, **failed**, **blocked by missing input**, **untested** or **out of scope** independently for each stage.

| Stage | Required evidence |
| --- | --- |
| Import | Reconcile the inventory, including skipped assets. Compare decoded pixels, colours, transparency, offsets, directions and available timing against an independent reference. |
| Reconstruction | Record the recipe, fit views and independent views. Exclude mirrors and repeated frames. Report missing and excess pixels, silhouette overlap and colour disagreement. Report volume overlap only for known geometry. For a single billboard, test [variant assembly](VARIANTS.md#acceptance--one-tree-from-one-billboard) and mark unseen depth as unknown. |
| Native export | Require a target package, independent readback and playback in the named runtime for the specific test case. A rendered PNG alone establishes only image export. |

**2D is complete** when the baselines have been rerun, every available title has a documented attempt and outcome, and gaps have reproducible follow-up cases for the atlas. List unavailable editions and the exact missing inputs separately. These stay blocked and can be resumed later without delaying the atlas.
