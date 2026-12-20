# FLARE 1.15 walking overlay

**Passed on Dec 20, 2026.** The browser ZIP loaded on Arrival in Empyrean Campaign 1.15. All eight headings matched movement after correcting the isometric row order. The [native comparison](evidence/flare-runtime.json) also verified the main-hand layer at the original sprite resolution.

The [adapter](adapters/flare.js) writes `mods/spritejank_smoke/` alongside a separate QA report. Use a disposable **Empyrean Campaign 1.15** profile. Place the overlay in the test profile’s mods directory and enable it after Fantasycore and Empyrean. Restart the engine after changing the mod list. FLARE resolves conflicting paths in [reverse load order](https://github.com/flareteam/flare-engine/blob/v1.15/src/ModManager.cpp#L139-L245).

Use a new [Brute](https://github.com/flareteam/flare-game/blob/v1.15/mods/empyrean_campaign/engine/classes.txt#L5-L15), [appearance 0](https://github.com/flareteam/flare-game/blob/v1.15/mods/fantasycore/engine/hero_options.txt#L6), and the [first equipment set](https://github.com/flareteam/flare-game/blob/v1.15/mods/empyrean_campaign/items/categories/level_1.txt). The actor is drawn via the [shirt](https://github.com/flareteam/flare-game/blob/v1.15/mods/fantasycore/items/base/armor/cloth/chest.txt) and its prop via the [main hand](https://github.com/flareteam/flare-game/blob/v1.15/mods/fantasycore/items/base/weapons/melee/dagger.txt). Move in each direction and toggle item 8. Only the prop should disappear.

| Slot | Item or appearance | Sheet |
| --- | --- | --- |
| Chest | 4, cloth_shirt | body |
| Main hand | 8, dagger | gear |
| Legs, feet, hands, off hand | 5, 6, 7, 11 | transparent |
| Head | head_short | transparent |

The seven overrides apply to any male avatar using those graphics. Other equipment or appearances may display stock parts. The overlay contains original renders and generated descriptors. It uses [Fantasycore’s existing parent states](https://github.com/flareteam/flare-game/blob/v1.15/mods/fantasycore/animations/hero.txt) and [directional priorities](https://github.com/flareteam/flare-game/blob/v1.15/mods/fantasycore/engine/hero_layers.txt).

Each 1536 × 1024 RGBA image contains 128 × 128 cells at pivot (64,96). Movement occupies columns 4–11 over 533 ms. The first export used [FLARE’s map directions](https://github.com/flareteam/flare-engine/blob/v1.15/src/UtilsParsing.cpp#L250-L277) directly as screen directions. The package checks agreed with the writer, but the courier faced 45° away from travel. On [isometric Arrival](https://github.com/flareteam/flare-game/blob/v1.15/mods/empyrean_campaign/maps/arrival.txt#L1-L10), [keyboard movement](https://github.com/flareteam/flare-engine/blob/v1.15/src/Avatar.cpp#L388-L398) selects rows 0, 2, 4 and 6 for left, up, right and down.

| Row | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Map label in descriptors and priorities | SW | W | NW | N | NE | E | SE | S |
| Screen heading in the source manifest | W | NW | N | NE | E | SE | S | SW |
| Main hand above chest | No | No | No | Yes | Yes | Yes | No | No |

The export report records both `worldRows` (map labels) and `rows` (screen headings). This mapping is specific to the tested isometric projection.

**Movement only.** The 64 movement poses are authored. The other 208 directional poses hold the first sample for their direction. The four stance cells supply these holds. Death uses explicit [frame rectangles](https://github.com/flareteam/flare-engine/blob/v1.15/src/AnimationSet.cpp#L187-L215) for all six samples to avoid indexing the walk. Strict packaging rejects the incomplete animation set.

## Playback evidence

The interactive test used the exact 11 mod files from the [browser export](evidence/browser.json). The engine loaded default, Fantasycore 1.15, Empyrean Campaign 1.15 and spritejank_smoke 1.0 in that order. The disposable save was Delrek, a Brute with appearance 0. Movement covered E, W, NW, SE, N, S, NE and SW. Temporary bindings U, H, O and G each combined two movement actions for the diagonals. The character turned with travel. K switched from equipment set 1 to 2 and back. That switch also removes the transparent buckler. The beacon disappeared and returned while the body stayed in place. The game saved and exited with code 0.

The separate automated test compared four launches of the same save at 1706 × 960 using SDL software rendering. It ran the stock campaign first, then the overlay with item 8 present, absent and restored. Only item 8 and its quantity were cleared in the third copy. The buckler stayed equipped. In the south-facing 128 × 128 tile, all 2,666 body pixels matched, all 238 visible beacon pixels changed on removal and the restored tile matched exactly. The comparison excludes animated scenery outside that tile. The engine logged a missing `images/menus/game_over.png` in all four runs, including the stock control. No new runtime errors appeared with the overlay.

The interactive check covers travel and facing. The native pixel test covers the initial stance. [Independent sheet readback](evidence/readback.json) covers all 64 movement poses, including timing metadata and 3,642 overlapping pixels. Frame-by-frame animation timing in the running game and combat playback remain unmeasured.

## Repeating the local Mac test

1. Follow the [browser build and readback steps](README.md#local-reproduction). The independent reader can also be run with `python3 -B qa/flare.py` in this directory.
2. Use the verified FLARE 1.15 Mac release. The disk image's GPL v3 prompt was accepted with authorization for this test. The image was mounted read-only, copied to temporary storage and ejected. Nothing was installed system-wide. The shipped x86_64 launcher lacked dependencies on the test Mac, starting with `libsharpyuv.0.dylib`. The QA script verifies the original engine and temporarily supplies SDL2, SDL2_image, SDL2_mixer and SDL2_ttf from the [PySDL2-DLL 2.32.10 Intel Mac wheel](https://pypi.org/project/pysdl2-dll/2.32.10/#files). Only the child process uses these frameworks.
3. Local inputs are the pinned wheel in `.local/downloads/` and `.local/qa/gate0/flare-check/arrival.zip`. The latter is a disposable Brute save, zipped from inside `saves/empyrean/` after the introduction, with active equipment set 1 and slot 1 on Arrival. Both inputs stay outside source control. The [test report](evidence/flare-runtime.json) records their hashes.
4. Run the following command from this directory, adjusting the path to the release copy. The [test](qa/flare_runtime.py) creates temporary profiles, loads slot 1 without audio, compares the 40th presented frame and checks logs against the stock control.

```sh
python3 -B qa/flare_runtime.py "/path/to/Flare.app/Contents/Resources"
```

Local screenshots and logs are in `.local/qa/gate0/flare-check/` under `stock`, `equipped`, `empty` and `restored`. The interactive run has its own `interactive.log` and `interactive-keys.txt`. No game assets, saved games or runtime libraries are in the browser export.
