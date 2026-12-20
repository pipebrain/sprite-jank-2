# Gate 0 · Freedoom Phase 2 walking probe

**Native load passed on 2026-12-20.** The Beacon Courier walked and turned on MAP01 in Chocolate Doom 3.1.1 with Freedoom Phase 2 v0.13.0. The missile attack switched to inherited artwork, as expected. This is a disposable walking test. Keep it out of production packages.

## What the PWAD changes

The [adapter](adapters/doom.js) validates all 64 level frames and their RGBA hashes. It uses v1’s [palette, patch and PWAD helpers](../../web/src/engine/browser-wad.js) unchanged. Each flat frame is 80 × 80 pixels with ground pivot (40,70). Quantisation uses PLAYPAL palette 0 from the target game, alpha cutoff 128 and no dithering. The PWAD contains indices and transparent column gaps. It carries no palette lump.

The stock [SKEL state table](https://github.com/chocolate-doom/chocolate-doom/blob/chocolate-doom-3.1.1/src/doom/info.c#L443-L478) has six chase pictures. Each lasts four tics. A–F select the nearest of the eight clip samples in order 0, 1, 3, 4, 5, 7. This retimes the 533 ms clip to 24/35 s. The [rotation rule](https://github.com/chocolate-doom/chocolate-doom/blob/chocolate-doom-3.1.1/src/doom/r_things.c#L475-L482) maps rotations 1–8 to S, SW, W, NW, N, NE, E, SE. Replacing all six letters together covers both halves of paired IWAD names such as `SKELA2D8`. Each of the 48 new pictures has its own unmirrored lump.

Standing reuses A/B. Melee G–I, missile J/K, pain L, death L–Q and resurrection Q–L retain IWAD pictures. The report separates 53 inherited views from the 48 authored walk patches and zero substituted walk patches. Strict export rejects the incomplete actor. This probe needs no DeHackEd patch or ID24 metadata. The included v1 arena places the first test actor (thing 66) at (−80,0), 208 units from the player, for inspection.

## Repeat the test

From the repository root with the downloaded packages unpacked under `.local/qa/gate0/`, run

```sh
python3 -B prototypes/gate0/qa/doom.py
```

The [independent reader](qa/doom.py) checks the pinned IWAD hash, palette, manifest revision, map placements, lump directory and every patch column, offset, colour index and opacity mask. Use `--structure-only` to skip playback. The full check plays a synthetic 60-tic demo in a temporary directory with dummy SDL audio and video, separate configs and saves, and autoload disabled. Logs and available SDL framebuffer captures are in `.local/qa/gate0/doom-check/`. Review the captures manually for movement. SDL builds without dummy frame capture can still run the demo. The headless test covers one player start, medium skill and the first encounter.

To inspect the overlay interactively in Chocolate Doom, run

```sh
chocolate-doom -noautoload -iwad .local/games/freedoom-0.13.0/freedoom2.wad \
  -merge .local/qa/gate0/doom/probe.wad -warp 1 -skill 3
```

The [game data notices](notices/Freedoom.txt) accompany the palette. Keep the IWAD, native captures and engine separate from the browser demo.
