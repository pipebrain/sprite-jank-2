# SpriteJank workspace trial

Open `dist/Workspace.html` in Chromium after building. The file runs offline. This branch also builds the [original Kestrel editor](../gate1/README.md) separately.

[Default workspace](evidence/desktop.png) · [Two views](evidence/two-views.png) · [Four views](evidence/four-views.png) · [Browser results](evidence/browser.json)

## Set up a workspace

Start in **Reconstruction** to align images, switch to **Layout** for a larger model view with history, or use **Four views** to work from several angles. Each workspace has its own arrangement. They all edit the same Kestrel model and share the active tool, brush, colour, selection, 3D cursor and undo history.

1. Click **+** beside the tabs to create a workspace from any of those templates or **Single viewport**. To start from an arrangement you have customized, use the active tab’s chevron and choose **Duplicate workspace**.
2. Double-click a tab to rename it. Drag tabs to reorder them or use **Move left** and **Move right** in the tab menu. With a tab focused, use the arrow keys, Home or End to switch workspaces.
3. Click the icon beside a panel title to change its type in place. Choose **3D Viewport** to make another view. The other panels can appear once per workspace. **Swap** trades places with a panel that is already open.
4. **Reset to template** restores the active tab’s original arrangement and cameras. **Delete workspace** removes that tab. Both ask for confirmation and preserve the model. The last workspace cannot be deleted.

## Try the shared cursor and ghost

1. Choose the **Four views** tab. The four cameras look at one editable model. The left **Tools** panel controls all four.
2. **Shift-click** a voxel to place the orange and white 3D cursor. You can also choose **3D Cursor** (C) and click, or type exact X, Y and Z coordinates in Tools. With **Select** (1), click a cell to mark it in cyan and use **Move cursor to selection** to snap the cursor there.
3. Choose **Add** (2) and hover over a shoulder in Front. The ghost shows the same target in Orbit, Side and Top. Compare the coordinates below each view. Dashes mark an obscured preview. Red dashes mark an invalid placement. An arrow points toward a cursor or target outside the current framing.
4. Move the pointer into Side. That camera now supplies the target. The tool stays on Add and the 3D cursor stays where you placed it. Leaving the model canvases clears the ghost.
5. Click to apply the preview. **Erase** (3) and **Paint** (4) affect occupied cells. Add fills empty cells. A 3 × 3 × 3 brush clips to the grid and counts as one Undo step. Choosing a swatch activates Paint unless Add is active.

The brush, colour, cursor and selection are shared across views. Navigating the camera, moving the cursor and previewing a cell leave both the model history and JSON export unchanged.

## Navigate and arrange panels

- Drag to orbit, Shift-drag to pan or scroll to zoom at the pointer. Lock rotation to pan with a normal drag. Use the angle menu to jump to any of the six axis views. Each camera keeps its own angle, pan, zoom, lock and grid.
- Press **F** to focus the hovered cell or the cursor if there is no target. The focus button always targets the 3D cursor. Press **Home** to frame the model while preserving orientation.
- To synchronize cameras, click the chain in **Front**, then **Side** and **Top**. The first view sets the zoom percentage and centre. All linked views use the same pixels per voxel, sized to fit the tightest visible panel at 100%. Panning across X in Front also moves Top. Panning along Z moves Side. Focus and framing apply to the linked group. Angles, rotation locks and grids stay independent. Leave Orbit unlinked to inspect the whole model, or add it to the same group. Click a chain again to return that view to its own scale.
- Choose **Window → New 3D Viewport** to add a camera. Drag a title into the centre of another panel to group them as tabs or drop it at an edge to split them. Drag a divider to resize. Double-click a title to maximize it and press Escape to restore.
- Reopen closed panels from **Window**. **Window → Reset workspace** restores the active tab’s template.
- Pin **Properties** to a reference to keep its offset controls and mask editor available while selecting another preview. Unpin to follow the selection.
- On phones, the top tabs switch workspaces and the bottom buttons switch panels. Each workspace remembers its compact panel and single camera separately. Choose **Tools → 3D Cursor** and tap the model to place the cursor. Returning to desktop width restores the desktop arrangement and camera links.

## What persists

When local storage is available, the browser remembers the tab order, active workspace and 3D cursor. Each tab retains its panel groups, sizes, maximized panel, pinned reference, cameras and links. The first run imports the previous active layout and any separately saved layout, leaving both original records intact. Storage for a standalone HTML file can depend on the browser and file location. If saving fails, the layouts remain usable until the page closes or reloads.

Model changes, imported images and undo history stay in the open session. **Export JSON** downloads a snapshot for inspection. Reloading the page starts with the included Kestrel model. Changing panels or switching workspaces within a session preserves edits.

## Build and check

Use the [Gate 1 prerequisites](../gate1/README.md#build-and-verify), including the verified Froxel worker and WASM, the locked web dependencies, Node, Python 3 and Playwright. From the repository root run

```sh
python3 -B prototypes/gate1/build.py --workspace
node --test prototypes/gate0/qa/contract.test.js prototypes/gate1/qa/model.test.js
node prototypes/workspace/qa/browser.cjs
node prototypes/workspace/qa/compact.cjs
node prototypes/workspace/qa/markers.cjs
node prototypes/workspace/qa/workspaces.cjs
node prototypes/workspace/qa/linked.cjs
```

The builder stages the shared editor and the workspace entry together in a temporary directory. The output under `prototypes/workspace/dist` includes the standalone file and a static site. The browser check exercises both variants in Chromium, serving the static files under a simulated subpath. The marker check compares four rendered canvases, an occluded shoulder placement, the shared brush footprint, independent cameras, cursor persistence and exported cells. The workspace check covers tab management, changing panel types, migration and storage failure. The linked check compares rendered views during pan, focus, unlinking and reload. The compact check uses emulated touch. Physical touchscreens and other browsers still need review.
