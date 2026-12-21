# SpriteJank 2.0 · Development and evidence

The v2 work began on `spritejank-2.0` from [v1 commit 663075b](https://github.com/pipebrain/SpriteJank/commit/663075b5193ee3f03c98ee205264377823c56b1e). The [v2 repository](https://github.com/pipebrain/sprite-jank-2) is public. The source branch is `spritejank-2.0`. GitHub Pages serves the [workspace](https://pipebrain.github.io/sprite-jank-2/) and [offline ZIP](https://pipebrain.github.io/sprite-jank-2/Workspace.zip) from the root of `gh-pages`. The original [Kestrel preview](https://pipebrain.github.io/sprite-jank-2/Kestrel.html) and [Kestrel ZIP](https://pipebrain.github.io/sprite-jank-2/Kestrel.zip) remain available. The [workspace alpha](../../prototypes/workspace/README.md) has its own build and editable project format. The [revision 3 design](SPRITEJANK_2_0_CODEX_HANDOFF.md) is preserved byte for byte from the handoff ZIP.

**Deployment caution.** The [inherited Pages workflow](../../.github/workflows/pages.yml) runs on pushes to `main` or manual dispatch and attempts to deploy the v1 studio from `src/sprite_gen/static`. It does not build the workspace or Kestrel. Check the intended artifact and publishing configuration before a release.

**M1 Gate 1 passed on Dec 20.** The [Kestrel editor](../../prototypes/gate1/README.md) reconstructs an original humanoid from three PNGs, supports mask and voxel correction, and keeps silhouette agreement separate from 3D occupancy. The [browser checks](../../prototypes/gate1/evidence/browser.json) recovered the clean model exactly after realigning a shifted side image. Gate 2 covers part separation, rigging and a short walk.

The Gate 0 [Beacon Courier lab](../../prototypes/gate0/README.md) exported one revision to both engines. Native Doom and FLARE movement tests passed. See the [decision record](GATE_0.md) and [source audit](PROVENANCE.md). The [WASM lab](../../prototypes/froxel-wasm/README.md) matched native Froxel on 60 cases. All three experiments have portable offline HTML builds.

| Target | Decision or evidence |
| --- | --- |
| Dec 20–21 | [v1 baseline and discrepancies](V1_AUDIT.md), [Froxel source map](FROXEL_MODULES.md), [FLARE animation and equipment](FLARE_AUDIT.md), local game downloads below. |
| Dec 22–23 | [Two-day WASM experiment](FROXEL_SPIKE.md) completed Dec 20 once the network was available. One reconstruction kernel tested. |
| Dec 24 | The WASM result supported starting [M1](planning/MILESTONES.md) early. Both Gate 0 runtime checks and Gate 1 reconstruction passed. |

## Workspace roadmap

Start with the [design review](planning/DESIGN_REVIEW.md) for the relationship between the original requirements, current editor and planned work. The [workspace milestone tracker](planning/MILESTONES.md#workspace-work-before-the-ux-atlas) separates implemented features from planned work. Interactive fusion is complete. Independent scoring comes next, followed by [reconstruction variants, Auto Solve and object assembly](planning/VARIANTS.md), including [sparse storage](planning/SPARSE_WORKSPACE.md). The [2D game test matrix](planning/GAME_TEST_MATRIX.md) tracks additional games before the UX atlas. These workspace milestones are separate from the M1 rigging gates.

## Local inputs

The following data stays under the ignored `.local/` directory. None is required to run the v1 browser demo. The [release checker](../../tools/qa/game_data.py) verifies pinned game files with Python 3.12+ from the repository root. Only `--fetch` contacts the release hosts. Do not start a second download to the same destination while a transfer is active.

```sh
python3 tools/qa/game_data.py
python3 tools/qa/game_data.py freedoom --fetch
python3 tools/qa/game_data.py flare --fetch
```

- **Froxel 0.8.0** — `.local/sources/Froxel/` contains the verified source snapshot, including tests, Cargo.lock, licenses, patches and build inputs. The compressed copy `.local/downloads/froxel-dfefdb649001.tar.gz` has local SHA-256 `21fbf5305a0f34878f3a1db74233038bd7a1840dff21955e20957b5eee7b2f61`. The two omitted media directories are documented in the spike plan. Use the archive for temporary native builds to avoid sidecar files on exFAT.
- **Freedoom 0.13.0** — The [release ZIP and CHECKSUM](https://github.com/freedoom/freedoom/releases/tag/v0.13.0) are in `.local/downloads/`. The ZIP matched the published SHA-256. The signature was not separately verified. Phase 2 is `.local/games/freedoom-0.13.0/freedoom2.wad`. Keep COPYING.txt, CREDITS.txt and CREDITS-MUSIC.txt with the download.
- **FLARE 1.15** — The [official Mac bundle](https://github.com/flareteam/flare-game/releases/tag/v1.15) contains the engine and game. The download matched the pinned release digest and the [file catalog](FLARE_AUDIT.md) contains the Empyrean Campaign. The verified image is `.local/downloads/flare-mac-v1.15.dmg`. The [native test](../../prototypes/gate0/FLARE.md) ran a temporary copy with isolated SDL libraries and a disposable save. No system installation was needed.

## What the game checks establish

The Phase 2 IWAD has SHA-256 `a8772e088847032510d97ba2312406a6998f21cbab44d4ff10696faa9c0ecd4b`. Its directory has 3,610 entries, 32 numbered map markers and all four DEMO entries. Every lump was within file bounds. The first 768 bytes of PLAYPAL exactly match all three v1 copies. This provides an independently identified source for the palette. Record per-asset attribution before bundling any demo.

Chocolate Doom 3.1.1 identified Phase 2. With dummy SDL audio/video, isolated config files and no autoload, `-timedemo demo1` finished 2,664 game ticks. Its 255 exit follows the engine's [timing report through I_Error](https://github.com/chocolate-doom/chocolate-doom/blob/chocolate-doom-3.1.1/src/doom/g_game.c#L2229-L2242). Ordinary `-playdemo demo1` timed out on the first attempt. With the end screen disabled it finished and exited 0. No user saves or stock assets were required from the original SpriteJank checkout. This is a headless check of the unmodified game data. There was no custom actor or visual inspection.

### Gate 0 follow-up

- Preserve the isometric heading and main-hand checks when integrating the [FLARE overlay](../../prototypes/gate0/FLARE.md). The first playback caught a one-row rotation that file validation alone missed.
- Preserve the distinction between the [stock-slot walk test](../../prototypes/gate0/DOOM.md) with inherited states and the v1 Vanilla and ID24 release paths.
- Carry the [shared frame contract](GATE_0.md) into the reconstruction, correction, rig and editing gates. The direct box renderer tests packaging independently of those stages.
