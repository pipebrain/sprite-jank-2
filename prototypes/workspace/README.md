# SpriteJank workspace trial

Open `dist/Workspace.html` in Chromium after building. The file runs offline. This branch also builds the [original Kestrel editor](../gate1/README.md) separately.

[Default workspace](evidence/desktop.png) · [Four views](evidence/four-views.png) · [Settings](evidence/settings.png) · [Omnibar](evidence/omnibar.png) · [Controls](evidence/controls.png) · [Browser results](evidence/browser.json)

## Customize the interface

**View** controls the status bar and optional top-bar buttons across all workspaces. The status bar starts visible. Click its storage indicator for details about what the browser saves. If storage fails while the bar is hidden, a temporary warning appears.

| Optional buttons | Default | Always available from |
|---|---|---|
| Export JSON | Hidden | File → Export JSON |
| Search commands | Hidden | View → Search commands… |
| Undo and Redo | Hidden | Edit → Undo or Redo |

On small screens **Menu** contains the File and Edit actions. **View** also offers fullscreen, a desktop maximize toggle and **Restore interface defaults**. Restoring those defaults leaves your workspace layouts and input settings intact.

**Edit → Settings** opens a searchable dialog with Interface, Controls and Storage. On compact screens use **Menu → Settings**. **Apply** saves changes across categories. **Cancel** discards the draft. Right-click menus for workspace tabs and model canvases are off by default. Enable them in **Interface**. A custom mouse binding takes priority on a canvas.

## Find a command

Choose **View → Search commands…** or press **Ctrl/Cmd + K** or **/**. The omnibar identifies the target viewport at the top. Hover over Front before using the shortcut to target Front. A menu or dialog can take keyboard focus without redirecting that view command to a different camera.

Try typing “how do I change the brush size”. Use the arrow keys to highlight a result, **Tab** to complete its name and **Enter** to run it. Commands with required arguments show a hint. A star pins a favourite. Choose **Window → Command Line** to keep a docked console open. It starts below the desktop so the views can stay aligned.

| Try this | Result |
|---|---|
| `tool add` | Activate Add in all views |
| `brush size 3` and then `brush shape sphere` | Use a three-cell diameter sphere |
| `cursor 16 10 24` | Set the persistent cursor in grid coordinates |
| `mirror x on` | Reflect edits across the grid’s X midpoint |
| `view front` and then `reference 50` | Show the registered front image at 50% opacity |
| `zoom 150` | Zoom the target camera and its linked peers |
| `slice y 5` or `slice off` | Limit editing to one plane or return to the full volume |
| `select box 0 0 0 16 16 24` | Select occupied voxels inside those bounds |
| `workspace new "Armour"` | Create a tab from the current template |
| `controls` | Open the active input profile |

Enter one command at a time. The parser accepts registered operations and validated parameters. The command line cannot execute scripts or system commands.

**Window → Command History** records up to 150 recent actions in this session. **Window → Undo History** tracks undoable changes to the model. To make a macro, tick replayable entries in Command History, give the sequence a name and click **Save as macro**. One step makes an alias. Use **Window → Macros** or type `@name` to run it in the current view. Steps run in their original order and use the current model and settings. For precise cell edits include the tool and its parameters before commands such as `voxel add 4 5 6`. Freehand drags are summarized in the log and cannot be replayed. **Esc** stops subsequent steps. Completed model edits can be undone individually.

## Configure inputs

Open **Settings → Controls** or press **Ctrl/Cmd + ,** in the default profile. Start with Default, Keyboard, Mouse, Touch, Blender, Photoshop or Gamepad. The last three offer alternate mappings. Switching the keyboard, mouse, touch and controller buttons on or off creates any desired combination. The interface remains accessible if all canvas inputs are disabled.

Search by command name or key. Click **+** on a command to add another binding. Conflicting inputs require a choice before reassignment. Editing a preset creates a custom copy. Duplicate, rename, reset, delete or export custom profiles. **Import profile** validates the JSON and keeps existing profiles intact.

| Device | Starting controls |
|---|---|
| Keyboard | Move the ghost with arrows, change depth with Page Up/Down, press Enter to apply or P to place the cursor. V cycles cameras. Tab cycles multiple visible canvases when one has focus. Shift + Tab leaves the canvas. Alt + arrows orbits and Shift + arrows pans. |
| Mouse | Click or drag with the active tool. In the Mouse preset, right-drag orbits and middle-drag pans. In Default, middle-drag orbits. The wheel zooms at the pointer. |
| Touch | Tap to apply, drag to paint or use Select to orbit. A second contact cancels a pending stroke. Drag two fingers to pan or pinch to zoom. |
| Gamepad | Opt in with the Gamepad profile or its device toggle. The left stick and D-pad move the ghost. The right stick orbits. Pad0 applies, Pad2/3 undo and redo, Pad6/7 zoom, Pad8 opens Controls and Pad9 opens the omnibar. |

The controller adapter reads browser-exposed buttons 0–16 and signed directions on axes 0–3. Other peripherals require a compatible browser input or an adapter. New actions belong in [commands.js](commands.js). Device names, gesture validation and preset bindings live in [input-profiles.js](input-profiles.js). [use-commands.js](use-commands.js) dispatches commands to the current editing session or a specific viewport. The renderer handles continuous gesture phases and picking.

## Set up a workspace

Start in **Reconstruction** to align images, switch to **Layout** for a larger model view with editing tools, or use **Four views** to work from several angles. Each workspace has its own arrangement. They all edit the same Kestrel model and share the active tool, brush, colour, selection, 3D cursor and undo history.

1. Click **+** beside the tabs to create a workspace from any of those templates or **Single viewport**. To start from an arrangement you have customized, use the active tab’s chevron and choose **Duplicate workspace**.
2. Double-click a tab to rename it. Drag tabs to reorder them or use **Move left** and **Move right** in the tab menu. With a tab focused, use the arrow keys, Home or End to switch workspaces.
3. Click the icon beside a panel title to change its type in place. Choose **3D Viewport** to make another view. The other panels can appear once per workspace. **Swap** trades places with a panel that is already open.
4. **Reset to template** restores the active tab’s original arrangement and cameras. **Delete workspace** removes that tab. Both ask for confirmation and preserve the model. The last workspace cannot be deleted.

## Try the shared cursor and ghost

1. Choose the **Four views** tab. The four cameras look at one editable model. The left **Tools** panel controls all four.
2. **Shift-click** a voxel to place the orange and white 3D cursor. You can also choose **3D Cursor** (C) and click, or type exact X, Y and Z coordinates in **Window → 3D Cursor**. With **Select** (1), click a cell to mark it in cyan and use **Move cursor to selection** to snap the cursor there.
3. Choose **Add** (2) and hover over a shoulder in Front. The ghost shows the same target in Orbit, Side and Top. Compare the coordinates below each view or open **Window → Ghost Voxel** for the target and affected cell count. Dashes mark an obscured preview. Red dashes mark an invalid placement. An arrow points toward a cursor or target outside the current framing.
4. Move the pointer into Side. That camera now supplies the target. The tool stays on Add and the 3D cursor stays where you placed it. Leaving the model canvases clears the ghost.
5. Click to apply the preview. **Erase** (3) and **Paint** (4) affect occupied cells. Add fills empty cells. Drag to apply a continuous stroke. A single Undo reverses the whole stroke.

The brush, colour, cursor and selection are shared across views. Navigating the camera, moving the cursor and previewing a cell leave both the model history and JSON export unchanged.

## Edit voxels

Choose a tool in **Tools** and edit its parameters in **Tool Settings**. Pick a swatch in **Colour**. Each window opens separately from **Window**. Closing a window keeps its values and the current tool active. These shortcuts refer to the Default profile.

- **[** and **]** step through 1, 3, 5 and 7 cell brushes. Choose Cube or Sphere. Combine X, Y and Z mirrors. A slice limits edits to its plane, so mirroring across its fixed axis is disabled.
- **Eyedropper** (I) or Alt/Option-click samples a colour and activates Paint. **Fill** (G) recolours face-connected cells of the sampled colour.
- **Box Select** (M) selects occupied voxels for painting or erasing. **Line** (L) and **Rectangle** (R) add empty cells between endpoints. Drag or choose two endpoints. Use a slice for precise depth.
- In any of the six axis views, use the image button to toggle the registered reference and adjust opacity. Front, Side and Top use the corresponding image, while Back, Left and Bottom show its reverse. An excluded image can still be displayed for comparison. Orbit hides the overlay. The image stays aligned during zoom and pan. The viewport menu toggles the XYZ guide.

## Navigate and arrange panels

- With the default controls, drag with Select or the middle button to orbit. Shift-drag or Space-drag pans. Scroll to zoom at the pointer. Rotation lock makes a normal drag pan. Use the angle menu to jump to any of the six axis views. Each camera keeps its own angle, pan, zoom, lock and grid.
- Press **F** to focus the hovered cell or the cursor if there is no target. The focus button always targets the 3D cursor. Press **Home** to frame the model while preserving orientation.
- To synchronize cameras, click the chain in **Front**, then **Side** and **Top**. The first view sets the zoom percentage and centre. All linked views use the same pixels per voxel, sized to fit the tightest visible panel at 100%. Panning across X in Front also moves Top. Panning along Z moves Side. Focus and framing apply to the linked group. Angles, rotation locks and grids stay independent. Leave Orbit unlinked to inspect the whole model, or add it to the same group. Click a chain again to return that view to its own scale.
- Choose **Window → New 3D Viewport** to add a camera. Drag a title into the centre of another panel to group them as tabs or drop it at an edge to split them. Drag a divider to resize. Double-click a title to maximize it and press Escape to restore.
- Reopen closed panels from **Window**. **Window → Reset workspace** restores the active tab’s template.
- Pin **Alignment** to a reference to keep its offset controls and mask editor available while selecting another preview. Unpin to follow the selection. **Silhouettes** compares reference masks. **3D Occupancy** compares volumes against the original model when available.
- On phones, the top tabs switch workspaces. Use the bottom buttons for common tools and **Windows** for the full list. Command Line, Command History, Macros, 3D Cursor and Ghost Voxel keep a live model alongside them. Each workspace remembers its compact panel and single camera separately. Choose **Tools → 3D Cursor** and tap the model to place the cursor. Returning to desktop width restores the desktop arrangement and camera links.

## What persists

When local storage is available, the browser remembers the tab order, active workspace and 3D cursor. Each tab retains its panel groups, sizes, maximized panel, pinned reference, cameras and links. The first run imports the previous active layout and any separately saved layout, leaving both original records intact. Existing layouts gain the new windows as inactive tabs alongside their former parent. Any previously docked Colour and Tool Settings windows keep their positions. Closing a migrated window keeps it closed after reload. Storage for a standalone HTML file can depend on the browser and file location. If saving fails, the layouts remain usable until the page closes or reloads.

Profiles, favourites, saved macros and reference display settings also use local browser storage. Model changes, imported images and undo history stay in the open session. **Export JSON** downloads a snapshot for inspection. Reloading the page starts with the included Kestrel model. Changing panels or switching workspaces within a session preserves edits.

## Build and check

Use the [Gate 1 prerequisites](../gate1/README.md#build-and-verify), including the verified Froxel worker and WASM, the locked web dependencies, Node, Python 3 and Playwright. From the repository root run

```sh
python3 -B prototypes/gate1/build.py --workspace
node --test prototypes/gate0/qa/contract.test.js prototypes/gate1/qa/model.test.js prototypes/workspace/qa/*.test.js
for suite in prototypes/workspace/qa/*.cjs; do
  [ "$suite" = prototypes/workspace/qa/ui.cjs ] && continue
  node "$suite" || exit 1
done
```

The builder stages the shared editor and the workspace entry together in a temporary directory. The output under `prototypes/workspace/dist` includes the standalone file and a static site. The browser check exercises both variants in Chromium, serving the static files under a simulated subpath. Other checks cover menu defaults, settings, layout migration, storage failure, command targeting, profile imports, macros, workspace restoration, rendered scale, linked cameras, shared ghost previews, reference alignment, exported voxel edits and Undo. Touch is emulated and gamepad data is simulated. Physical devices and other browser engines still need review.
