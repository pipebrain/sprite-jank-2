# SpriteJank workspace trial

Open `dist/Workspace.html` in Chromium after building. The file runs offline. This branch also builds the [original Kestrel editor](../gate1/README.md) separately.

[Default workspace](evidence/desktop.png) · [Two views](evidence/two-views.png) · [Four views](evidence/four-views.png) · [Browser results](evidence/browser.json)

## Try the shared cursor and ghost

1. In the workspace picker, choose **Four views**. The four cameras look at one editable model. The left **Tools** panel controls all four.
2. **Shift-click** a voxel to place the orange and white 3D cursor. You can also choose **3D Cursor** (C) and click, or type exact X, Y and Z coordinates in Tools. With **Select** (1), click a cell to mark it in cyan and use **Move cursor to selection** to snap the cursor there.
3. Choose **Add** (2) and hover over a shoulder in Front. The ghost shows the same target in Orbit, Side and Top. Compare the coordinates below each view. Dashes mark an obscured preview. Red dashes mark an invalid placement. An arrow points toward a cursor or target outside the current framing.
4. Move the pointer into Side. That camera now supplies the target. The tool stays on Add and the 3D cursor stays where you placed it. Leaving the model canvases clears the ghost.
5. Click to apply the preview. **Erase** (3) and **Paint** (4) affect occupied cells. Add fills empty cells. A 3 × 3 × 3 brush clips to the grid and counts as one Undo step. Choosing a swatch activates Paint unless Add is active.

The brush, colour, cursor and selection are shared across views. Navigating the camera, moving the cursor and previewing a cell leave both the model history and JSON export unchanged.

## Navigate and arrange panels

- Drag to orbit, Shift-drag to pan or scroll to zoom at the pointer. Lock rotation to pan with a normal drag. Use the angle menu to jump to any of the six axis views. Each camera keeps its own angle, pan, zoom, lock and grid.
- Press **F** to focus the hovered cell or the cursor if there is no target. The focus button always targets the 3D cursor. Press **Home** to frame the model while preserving orientation.
- Choose **Window → New 3D Viewport** to add a camera. Drag a title into the centre of another panel to group them as tabs or drop it at an edge to split them. Drag a divider to resize. Double-click a title to maximize it and press Escape to restore.
- Reopen closed panels from **Window**. **Window → Reset workspace** restores the default arrangement and keeps the model open.
- Pin **Properties** to a reference to keep its offset controls and mask editor available while selecting another preview. Unpin to follow the selection.
- On phones, use the bottom tabs to switch panels. Choose **Tools → 3D Cursor** and tap the model to place the cursor. Returning to desktop width restores the desktop arrangement.

## What persists

The workspace picker offers **Reconstruction**, **Four views**, and one named layout slot. The browser also remembers the 3D cursor coordinates, last desktop arrangement and camera settings when local storage is available. Storage for a standalone HTML file can depend on the browser and file location.

Model changes, imported images and undo history stay in the open session. **Export JSON** downloads a snapshot for inspection. Reloading the page starts with the included Kestrel model. Layout changes and preset switches within a session preserve edits.

## Build and check

Use the [Gate 1 prerequisites](../gate1/README.md#build-and-verify), including the verified Froxel worker and WASM, the locked web dependencies, Node, Python 3 and Playwright. From the repository root run

```sh
python3 -B prototypes/gate1/build.py --workspace
node --test prototypes/gate0/qa/contract.test.js prototypes/gate1/qa/model.test.js
node prototypes/workspace/qa/browser.cjs
node prototypes/workspace/qa/compact.cjs
node prototypes/workspace/qa/markers.cjs
```

The builder stages the shared editor and the workspace entry together in a temporary directory. The output under `prototypes/workspace/dist` includes the standalone file and a static site. The browser check exercises both variants in Chromium, serving the static files under a simulated subpath. The marker check compares four rendered canvases, an occluded shoulder placement, the shared brush footprint, independent cameras, cursor persistence and exported cells. The compact check uses emulated touch. Physical touchscreens and other browsers still need review.
