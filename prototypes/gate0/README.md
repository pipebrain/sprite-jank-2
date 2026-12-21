# Beacon Courier · Gate 0

Open `dist/Beacon-Courier.html` in Chromium. Pause or scrub the walk, choose a direction, and switch FLARE between body, gear and the assembled result. The left preview uses the exact PLAYPAL indices supplied to the WAD encoder, before game lighting. The slider follows the source clip. The left view holds the previous selected picture at samples 2 and 6. The game controls its own tic timing.

**Download both targets** writes `Beacon-Courier.zip`. It contains the [Freedoom test arena](DOOM.md), [FLARE overlay](FLARE.md), source fixture, profile, shared manifest, notices and separate reports for each game. Use disposable test profiles. Doom inherits other states, and FLARE holds the first pose for other states. Strict export rejects both incomplete packages. See the [decision record](../../docs/spritejank-2.0/GATE_0.md) for the exact test boundaries and runtime status.

## Single frames

For a still, `renderFrame(asset, profile, 'level', 'S', 0)` in [core/manifest.js](core/manifest.js) returns the body, gear and flat RGBA passes for one camera, direction and sample. Set the camera's width and height to 1–2,048 pixels each and place its pivot within that frame. The [PNG writer](adapters/png.js) accepts the flat pass directly.

A complete walk retains three passes per frame. Its limit remains 4,194,304 pixels summed over all cameras, directions and eight samples, or 48 MiB of stored RGBA data. The bundled game exports still use their original fixed frame sizes.

## Local reproduction

Run in this directory with the [verified Phase 2 IWAD](../../docs/spritejank-2.0/README.md), Python 3.12+, Pillow, Chocolate Doom 3.1.1, Node with module hooks, and v1's locked web dependencies. Tested with Node 26.14.0 and Vite 6.4.6. Use `npm ci --prefix ../../web` to prepare the dependencies on a fresh checkout or set `WEB_MODULES` to the absolute path of an existing matching `node_modules`. The build checks versions and extracts only the first palette from the verified IWAD. It stages TypeScript and Vite outside the checkout. The generated web assets and portable file go to the local ignored `dist/` directory.

```sh
node --test qa/contract.test.js
python3 -B build.py
node qa/browser.cjs
python3 -B qa/verify.py
```

The browser test uses Playwright for Node, tested with 1.63.0 and Chromium headless shell 141.0.7390.37. Set `NODE_PATH` and `CHROMIUM_PATH` for a separate install. It runs against the production files in fresh contexts, blocks external requests, checks both launch modes and writes the matching ZIP to `../../.local/qa/gate0/`. The verifier validates the exact 18 entries and compares the separate manifest download before unpacking into that QA directory. It runs the two independent readers and a native Chocolate Doom demo. The FLARE reader performs file and pixel checks only.

Review [browser evidence](evidence/browser.json), [package results](evidence/readback.json), [native FLARE results](evidence/flare-runtime.json), [desktop](evidence/desktop.png) and [narrow layout](evidence/mobile.png). Native captures and logs stay in `../../.local/qa/gate0/doom-check/` and `../../.local/qa/gate0/flare-check/`. The distribution includes no game installation. The [FLARE notes](FLARE.md) cover the interactive test and the separate Mac replay command.
