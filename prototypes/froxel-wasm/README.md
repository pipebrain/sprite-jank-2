# SpriteJank reconstruction lab

Open `dist/SpriteJank-Lab.html` in Chromium, choose a test case and drag the model to rotate it. **Run again** sends the selected masks to a Web Worker. The worker runs the compiled Rust kernel. The comparison on the main thread checks every returned field against results recorded from Froxel 0.8.0. The swatches identify palette slots. They use diagnostic colours for legibility.

The interactive page and the static site are generated locally. Both work without a native Froxel process. See the [experiment report](../../docs/spritejank-2.0/FROXEL_SPIKE.md) for measurements, scope and the decision.

## Rebuild

Run these commands in this directory. The recorded inputs and expectations live in [evidence/reference.json](evidence/reference.json) and [evidence/sweep.json](evidence/sweep.json). The 50 additional cases are only used by the tests. The comparison stops on any changed input or result.

Requirements include Python 3.10+ with support for strict zip, Rust with the `wasm32-unknown-unknown` target, the wasm-bindgen CLI matching Cargo.lock, and Vite. The tested versions were Python 3.15.2, Rust 1.100.1, wasm-bindgen 0.2.130, Node 26.14.0 and Vite 6.4.6. `build.py` uses Cargo in locked offline mode. On a fresh machine, fetch the crates with `cargo fetch --locked` and install the locked web dependencies with `npm ci --prefix ../../web` first. Set `VITE_BIN` or `WASM_BINDGEN` to use existing binaries elsewhere.

```sh
# A native filesystem for Rust build products avoids sidecars on external volumes.
export CARGO_TARGET_DIR="$(mktemp -d)/target"
cargo fmt --check
cargo clippy --locked --offline --all-targets -- -D warnings
python3 -B build.py
```

The build runs Rust tests, compares the host executable with all recorded results, builds the release library and generates JS bindings. Vite produces two versions.

* Serve `dist/` under any static subpath. For local inspection use `python3 -m http.server 8090 --bind 127.0.0.1 --directory dist` and open [the local site](http://127.0.0.1:8090/). The worker resolves its WASM file relative to its script.
* Open `dist/SpriteJank-Lab.html` directly for the portable version. It contains the same module, worker, cases and notices. It can start offline. No web server or installation is needed to run the file.

## Verify in Chromium

Use Playwright for Node with Chromium available. This run used Playwright 1.63.0 with a separate Chromium 141.0.7390.37 headless shell. Set `NODE_PATH` to the directory containing the Playwright package and `CHROMIUM_PATH` to the browser executable if they are outside the defaults.

```sh
node verify.cjs
```

The script temporarily serves the build at a nested path on 127.0.0.1 and blocks external requests. It sets the browser offline after the initial load, repeats all ten cases, tests the 50 additional inputs, and checks guards, a deliberately wrong colour, the selector and rotation. It writes timings, hashes and desktop and narrow viewport screenshots to `evidence/`. A fresh offline context opens the portable file and checks all ten choices and the bundled notices. The normal page has no test API. The static runner uses `?qa` to access the worker during testing.

## Recapture the independent reference

Use the pinned [Froxel snapshot](https://github.com/theromis/Froxel/tree/dfefdb6490011fe324f4585aac5e7e176ee4b982) and its own Cargo.lock. The following example assumes the local audit archive from [setup](../../docs/spritejank-2.0/README.md). A first native build needs the desktop dependencies from Cargo. The dev profile changes reduce build cost. Leave optional CLIP features disabled.

```sh
work="$(mktemp -d)"
tar -xzf ../../.local/downloads/froxel-dfefdb649001.tar.gz -C "$work"
(
  cd "$work/Froxel" || exit 1
  export CARGO_TARGET_DIR="$PWD/target"
  cargo build --locked --bin froxel -j 4 \
    --config 'profile.dev.package."*".opt-level=0' \
    --config 'profile.dev.opt-level=0' --config 'profile.dev.debug=0'
)
python3 -B build.py --froxel "$work/Froxel/target/debug/froxel"
```

The harness resets an in-memory MCP document before each carve and reads its actual cells in the same session. It validates the reported bounds, cell counts and per-mask coverage. The ten example cases have independent geometry, colour or error checks. For the additional seeded cases the native output is the reference. The build refuses to overwrite different saved results. To inspect a new capture independently, run `python3 -B reference.py --froxel /path/to/froxel --output /tmp/capture.json`, adding `--sweep` for the generated cases.

## Protocol and limits

`carve(bytes)` accepts UTF-8 JSON, demonstrated by [stair.json](../../tools/qa/fixtures/stair.json). The native host also accepts one JSON object per line. Each request contains explicit XYZ size and origin, `cellsPerPixel: 1`, coverage from 0 through 1 and two to six different cardinal views. Each image row is ASCII. Dot and space are empty. Supply one integer palette slot or a character legend per view. Slots run from 1 through 255. A successful response contains sorted `[x,y,z,slot]` tuples, size, occupied bounds, and a grid and covered count for each view. An empty intersection has no cells and null bounds. Rejections return an error string under `error`.

Each side is capped at 128, the box at 100,000 cells and the request at 256 KiB. Occupied cells must lie in Froxel’s world from −1024 through 1023 on each axis. These limits keep the experiment small enough for exact readback. The lab has no editor, uploads, image decoder, rescaling, depth maps, smoothing, shell erosion or game adapter.

The adapted source and [Froxel MIT notice](LICENSE-FROXEL) identify Roman Vasilyev and the pinned commit. The build collects the project, Froxel, and Rust dependency notices into `dist/NOTICES.txt` and embeds them in the portable copy.
