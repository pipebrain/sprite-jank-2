# SpriteJank workspace trial

Open `dist/Workspace.html` in Chromium after building. The file runs offline. This branch also builds the [original Kestrel editor](../gate1/README.md) separately.

[Default workspace](evidence/desktop.png) · [Two views](evidence/two-views.png) · [Four views](evidence/four-views.png) · [Browser results](evidence/browser.json)

## Try a second view

1. Choose **Window → New 3D Viewport**. Keep one view in Orbit and change the second camera to Front, Side or Top.
2. Zoom or toggle the grid in one viewport. Choose a colour in **Palette** and paint a visible voxel in the last viewport you used. Both views display the edit. **Undo** and **History** belong to the shared model.
3. Drag a title into the centre of another panel to group them as tabs. Drop it at an edge to split them. The three-dot menu offers the same operations. Drag a divider to resize. Double-click a title to maximize it and press Escape to restore.
4. Close a panel and reopen it from **Window**. Use **Window → Reset workspace** to restore the default arrangement. The model stays open.
5. Pin **Properties** to one reference. Selecting another preview now leaves the offset controls and **Edit mask** attached to the pinned reference. Unpin to follow the selection again.

Keys **1–4** choose Orbit, Add, Erase and Paint in the active viewport. The colour is shared. Selecting a swatch keeps Add active if you are adding voxels. On phones, use the bottom tabs to switch panels. Returning to desktop width restores the desktop arrangement.

## What persists

The workspace picker offers **Reconstruction**, **Four views**, and one named layout slot. The browser also remembers the last desktop arrangement and camera settings when local storage is available. Storage for a standalone HTML file can depend on the browser and file location.

Model changes, imported images and undo history stay in the open session. **Export JSON** downloads a snapshot for inspection. Reloading the page starts with the included Kestrel model. Layout changes and preset switches within a session preserve edits.

## Build and check

Use the [Gate 1 prerequisites](../gate1/README.md#build-and-verify), including the verified Froxel worker and WASM, the locked web dependencies, Node, Python 3 and Playwright. From the repository root run

```sh
python3 -B prototypes/gate1/build.py --workspace
node --test prototypes/gate0/qa/contract.test.js prototypes/gate1/qa/model.test.js
node prototypes/workspace/qa/browser.cjs
node prototypes/workspace/qa/compact.cjs
```

The builder stages the shared editor and the workspace entry together in a temporary directory. The output under `prototypes/workspace/dist` includes the standalone file and a static site. The browser check exercises both variants in Chromium, serving the static files under a simulated subpath. The compact check uses emulated touch. Physical touchscreens and other browsers still need review.
