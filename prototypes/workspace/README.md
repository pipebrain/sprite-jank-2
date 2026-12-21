# SpriteJank workspace alpha

Use the [web workspace](https://pipebrain.github.io/sprite-jank-2/), unzip the [offline build](https://pipebrain.github.io/sprite-jank-2/Workspace.zip) or open `dist/Workspace.html` in Chromium after building. The file runs offline. The [original Kestrel editor](../gate1/README.md) is a separate build. This guide describes the current workspace. [Reconstruction variants and linked objects](../../docs/spritejank-2.0/planning/VARIANTS.md) are planned.

[Starter cube](evidence/starter.png) · [New project](evidence/new-project.png) · [First voxel](evidence/first-voxel.png) · [Kestrel](evidence/desktop.png) · [Four views](evidence/four-views.png) · [Settings](evidence/settings.png) · [Quick entry](evidence/omnibar.png) · [Compact view with Command List](evidence/compact.png) · [Controls](evidence/controls.png) · [Browser results](evidence/browser.json)

## Create and save a model

The editor starts with a solid orange **SJ2 Cube**. It occupies 16 × 16 × 16 cells in a 24 × 24 × 24 grid. The faces are blank for designing the logo. New installations open in **Layout**. Existing installations retain their workspace tabs.

1. Choose **File → New → Empty → Create** for a blank **128 × 128 × 128** grid. The 3D cursor starts at (64, 64, 64). **Custom** starts with the same dimensions. You can choose whole numbers from 1 to 512 per axis, up to 2,097,152 cells total, including empty space. For example, 512 × 512 × 8 fits.
2. **Add** starts active. Hover over the grid to preview the first voxel and click to place it. In **Four views**, the other three cameras show the same preview. Click an existing face to build out from it.
3. Choose **File → Save** and name the project. The editable `.spritejank.json` file contains the grid size, palette, references, base voxels and individual edits. **Save As** creates a separate file. Browsers with a writable file picker can update a file in place. Other browsers download a copy each time. Check the download before closing.
4. Use **File → Open** to continue from a project or a version 1 JSON snapshot. **Export JSON** produces a snapshot with final voxel positions and comparison scores. Older snapshots lack the original colours under repainted or deleted voxels. Importing one starts a new unsaved project. The earlier sprite-sheet ZIP format is separate.
5. **Edit → Clear Scene** asks for confirmation, then removes the voxels and reference images while retaining dimensions and palette. One **Undo** restores them. Replacing a project starts fresh undo history and centres the cursor. An asterisk marks unsaved changes. New, Open, examples and tutorials offer Save, Discard and Cancel before replacing edits.

The default file shortcuts are **Ctrl/Cmd + N**, **Ctrl/Cmd + O**, **Ctrl/Cmd + S** and **Ctrl/Cmd + Shift + S**. Browser-reserved shortcuts can take priority. The File menu and Command List offer the same operations.

## Slice and review sprite sheets

Choose **File → Sprite Processor** or enter `sprite processor` in the Command Line. This opens a workspace with six independent windows. The Window menu can also open any of them in an existing layout. On a narrow screen use the Sheets, Preview, Slice, Frames, Frame and Output buttons.

1. Drop one or more PNGs onto **Sheet Preview**, or choose **Open sheets**. The **Sprite Sheets** list shows frame counts and flags warnings. Processing runs locally. Switching between sources keeps your edits.
2. Inspect the numbered outlines and thumbnails. **Auto detect** looks for separate foreground shapes and groups nearby small details. It prefers transparency and can remove a consistent edge colour or repeating checkerboard. Review light highlights, shadows and detached weapons. **Keep original** disables background cleanup.
3. For regular sheets, choose **Uniform grid** in **Slice Settings**. Set columns, rows, gap and outer margin in pixels. Empty cells keep their positions. For a single row of irregular poses, choose **Horizontal strip** and enter the expected count. It can split thin connections and warns about mismatches. It never duplicates a missing frame. **Slice sheet** replaces the current cuts and labels. Undo restores them.
4. Drag a crop or its corners. Use **Draw frame** to add a rectangle or **Place pivot** to set its anchor. The wheel zooms and the middle button pans. The corresponding toolbar controls also work with touch. **Frame Properties** accepts exact source pixels from the top left. Pivot coordinates are relative to the crop, initially at its bottom centre, and can lie outside it. Fill in Pose and Angle when known. Use **Frames** to reorder or exclude entries. Overlapping detected crops can have separate pixel masks. Draw a manual rectangle to take all processed pixels in a region.
5. In **Sheet Output**, set the nearest-neighbour scale for this sheet, or use **Fit 128** to shrink every crop by the same percentage. **Export PNG** writes the selected frame. **Export ZIP** writes included frames and a manifest with source rectangles, labels, pivots and scaled dimensions. **Export all sheets** in Sprite Sheets creates a numbered folder per source, even for duplicate filenames.
6. For a guide, choose Front, Side or Top and click **Use as guide**. The scaled frame must fit within 512 × 512. The existing reference importer handles grid growth and new projects. Return to the model workspace to undo a guide import. Slicing alone leaves the voxel project unchanged.

**Save recipe** downloads the current sheet's edits as a small `.slices.json` file. Reopen the original PNG and choose **Load recipe** to continue. The recipe checks dimensions and a fingerprint of decoded pixels. Keep the PNG and the recipe together. File → Save and project recovery cover the voxel project. Unsaved sheet edits last only for the current browser session.

Undo and Redo follow the active sheet window. Each source keeps up to 32 edits. The Command Line also accepts `sheet select 2`, `sheet scale 50`, `sheet undo` and `sheet redo`.

| Limit | Value |
| --- | --- |
| Open sheets | 64 PNGs, up to 32 MiB each |
| Source dimensions | 8,192 px per side and 16,777,216 pixels per sheet |
| Frames | 256 per sheet, 2,048 included per batch |
| Output scale | 1–400% in whole percentages |
| Output dimensions | 8,192 px per side and 8,388,608 pixels per frame |
| ZIP | 33,554,432 output pixels across all included frames |

## Import game sprites

Choose **File → Import game sprites**, **Game sprites** in the Sprite Sheets window, or enter `import game sprites` in the Command Line. You can also drop a WAD, a Duke3D GRP or a set of animation TXT and PNG files onto Sheet Preview. The browser reads the selected files locally. Game files are not bundled with the editor.

| Source | What to open | Example search |
| --- | --- | --- |
| Freedoom Phase 1 or 2 | One self-contained `.wad` containing sprite markers and PLAYPAL | `SKEL` in Phase 2 |
| Doom, Doom II, Chex Quest 3, Heretic or Hexen | A single self-contained WAD with PLAYPAL | `GOR1` in Chex Quest 3 |
| Duke Nukem 3D | `DUKE3D.GRP` containing the base palette and ART files | `LIZTROOP` or `Tile 1680` |
| FLARE Empyrean Campaign | The `mods` folder containing `fantasycore` and `empyrean_campaign` | `skeleton_mage_boss run` |
| FLARE equipment | The same folder, or one animation TXT plus its PNGs and any included definitions | `avatar/male/dagger run` |

Open one WAD or GRP at a time, up to 128 MiB. The command aliases `import chex` and `import duke3d` open the same game browser. For FLARE, each PNG can be up to 32 MiB. Select up to 2,048 animation definitions, each up to 1 MiB and together up to 16 MiB.

On macOS the FLARE folder is under `Flare.app/Contents/Resources/mods`. In the folder picker press **Cmd + Shift + G** to enter a full path. Selecting the full folder resolves inherited definitions, duplicate basenames and campaign overrides. For individual files choose **TXT + PNG**. When two different folders contain the same filename, use the folder picker to preserve the paths.

1. Type a code, character name, equipment layer or clip into the search field. Click a row to preview its first pose. Click **Import sheet** for the current result or check several rows to import them together. The most recent catalog remains available until the editor closes or another source replaces it.
2. **Pose views** shows all directions for one pose at a common scale and pivot. Use the arrows to move through poses while retaining the selected direction when available. A mirrored view and a reused rectangle are labelled because they share pixels with another slot. Artist changes to pose or angle labels affect grouping.
3. **Edit sheet** opens the packed image for cropping and pivot edits. **Slice Settings** shows the original offsets, rotation or clip information. **Restore native frames** brings back the original order, labels, pivots and cuts. Each sheet has its own Undo.
4. The **Frames** filter can isolate one pose across directions or one direction across time. It affects the filmstrip only. The eye button and **Include in ZIP** control export. The same PNG, ZIP, recipe and guide operations work as for other sheets. Import the same family, actor, animation, tile or clip before loading a game recipe.

### What survives import

**Doom.** Each family becomes an editable atlas. Rotation zero remains a single all-angle view. A second pose/rotation pair in a patch name supplies reflected pixels and can refer to a different pose. Its editable horizontal pivot is the crop width minus the source offset. The manifest preserves both original offsets, patch name and index, pose letter, rotation and mirror flag. Missing rotations stay missing. WAD patches alone do not specify animation timing.

**Chex Quest 3.** The WAD importer also reads non-interlaced indexed PNG sprites whose visible palette entries agree with PLAYPAL. It preserves transparent indices, partial alpha and signed `grAb` offsets. To inspect one, select `GOR1` and advance to `GOR1D0`. Its pivot is (16, 38).

**Save PLAYPAL** writes the first bank as a 768-byte `.lmp` for the project palette importer. A ZIP retains all 256 original colours in `source.origin.palette` and an `.idx` file alongside each PNG. Read one unsigned palette index per output pixel in row order. Use PNG alpha to determine transparency. This preserves duplicate palette entries and opaque index zero. Opening the sheet leaves the voxel project palette unchanged.

**Duke Nukem 3D.** Open **Duke3D GRP** and search by actor, tile number or ART filename. For example, choose **Assault Trooper · LIZTROOP** to compare five original directions and three mirrors. **Reconstruct voxels** excludes mirrors by default. Only verified complete poses are grouped. Individual tiles remain available, including scenery and tiles outside the named actor sets. An ART animation is a sequence of distinct frames, each with one view. Its playback type and speed are in the manifest.

The importer preserves ART tile numbers, offsets and source indices. It expands the six-bit VGA channels by multiplying by four and treats slot 255 as transparent. **Save RGB palette** downloads a 768-byte RGB `.pal` for the project palette importer. Exported ZIPs include pixel indices alongside the PNGs. The importer reads literal tile identifiers without running game scripts. This workflow produces sheets and voxel projects. It does not write GRP archives.

**FLARE.** A sheet represents a clip and image, with time steps independent of direction slots. The importer reads packed rectangles, named image aliases, inherited definitions and regular grids. The manifest keeps clip duration, playback type, action markers, source image, original positions, offsets, subframe numbers, map directions and isometric screen directions where applicable. Loot and effects keep their slot numbers without assigning camera angles. Colour and alpha modifiers apply to exported pixels. Each layer stays separate for review. To generate voxels from a layer, select a frame and choose **Reconstruct voxels**.

The FLARE 1.15 artwork uses straight 8-bit RGBA. The decoder preserves low-alpha colours before applying any tint. Other supported PNG formats use the browser decoder. Oversized atlases up to 8,192 px per side and 37,748,736 pixels split into windows of at most 16,777,216 pixels. The splitter keeps whole poses together. Window coordinates are local to Sheet Preview, while `frame.source` keeps original atlas coordinates. A single pose that exceeds the window budget produces an error. The regular ZIP budget still applies across the selected sheets.

### Local release verification

To repeat the [classic archive checks](qa/verify-classic-sources.mjs), supply your own files. Each argument is optional when testing a subset. The verifier compares the Chex PNG with independently decompressed indices and checks every Duke sheet against its source ART columns and palette.

```sh
node prototypes/workspace/qa/verify-classic-sources.mjs .local/games/*.WAD .local/games/DUKE3D.GRP
```

The five [WAD baselines](../../docs/spritejank-2.0/planning/GAME_TEST_MATRIX.md#baselines-to-rerun) yielded 821 families and 8,607 views. The Duke archive yielded 2,706 populated tiles, 62 ART animations and 64 complete poses across 10 actors. The 512 directional slots include 192 mirrors. These figures apply to the tested archives.

From the repository root, use Node 22 or later and supply the original WADs and the extracted FLARE mods directory. The check reads local files without modifying them. The browser suite `qa/game-import.cjs` uses synthetic artwork and requires no game data.

```sh
node prototypes/workspace/qa/verify-game-sources.mjs \
  .local/games/freedoom-0.13.0/freedoom1.wad \
  .local/games/freedoom-0.13.0/freedoom2.wad \
  .local/games/flare-1.15-sprites/mods
```

| Local release | Verified inventory |
| --- | --- |
| Freedoom 0.13.0 Phase 1 | 113 families, 853 sprite patches, 1,035 views including 182 mirrors |
| Freedoom 0.13.0 Phase 2 | 140 families, 1,350 sprite patches, 1,730 views including 380 mirrors |
| FLARE 1.15 | 330 definitions including two without images, 296 referenced PNGs, 1,980 clips and 70,897 frame slots across 1,998 review sheets |

The release check compares patch pixels and palette indices for both WADs, and verifies the animation metadata and crop bounds for FLARE. During 1B a separate comparison against Pillow matched all 296 source images before tinting. Browser readback of the skeleton mage’s 64 running frames matched positions, pivots, alpha and visible RGB, including translucent pixels. See the [source records and credits](../../docs/spritejank-2.0/PROVENANCE.md) before distributing any game artwork.

## Reconstruct voxels

Select a frame in **Sprite Processor**. Open **Sheet Output → Reconstruct voxels** or **File → Reconstruct voxels**. On a phone, open **Output**. The Command Line accepts `sheet reconstruct` with an optional `hull`, `inflate` or `fusion` argument.

1. **Choose one pose.** A named pose groups views of the same instant. Review their directions before solving. Blank frames are skipped. Mirrored or reused views start unchecked when independent views exist. An unlabelled sheet starts with the selected image as Front. For a five- or eight-image turnaround, choose whether the subject turns toward screen left or right after Front. Keep successive moments of an animation separate.
2. **Register the views.** Use the checkboxes to include views. To combine separate PNGs, select a source sheet and frame, press **+**, then assign its direction. Each pivot points to the same place in space. Positive X and Y shifts move that image right and down in original pixels. For example, if the feet sit three pixels too high in Side, add 3 to its Y shift. Adjustments here leave the sheet cuts intact. **S · Front** looks from −Y and **W · Right** looks from +X at a figure facing screen left. Top and Bottom look along Z. FLARE starts at an estimated 30° elevation, which you can adjust.
3. **Compare the candidates.** **Visual hull** keeps cells that project onto opaque pixels in every included view. It needs at least two nonparallel views. **Inflate** takes the radio-selected image as its front and adds symmetric depth, tapering toward the silhouette. Change **Inflate depth** to control its thickness in voxels. Switch methods without changing registration. Drag the preview to orbit, scroll or pinch to zoom, and Shift-drag to pan when zoomed in.
4. **Check the fit.** The percentage divides matching silhouette pixels by the union of the input and projected silhouettes across included views. Teal marks matches, orange marks missing pixels and pink marks extra pixels. The extra count includes projections outside the image. Inspect narrow limbs, thin weapons and the back. Even perfect silhouette overlap can hide an incorrect interior. If the hull removes too much, align the views, exclude a conflicting view or try Inflate.
5. **Keep the result.** **Download project** saves a standalone editable `.spritejank.json` without changing the current model. **Create project** opens the choice in Layout with up to four cells of editing room on each side. Unsaved work prompts for Save, Discard or Cancel. Use **File → Save** for the new model. Both paths keep coloured interior cells for carving. The project contains the resulting voxels and palette. To repeat the solve, also use **Save setup**. Reopen the same sheets, restore any custom cuts, pivots and background settings with their slice recipes, then **Load setup** in the dialog.

**Grid limit** defaults to 64 and ranges from 8 to 128 per side. The solver reads the original crops before the Sheet Output scale, downsamples all included views at a common scale and keeps small sprites at native resolution. A setup holds up to ten frames totalling 33,554,432 source pixels. **Alpha cutoff** applies to the processed pixels. To recover faint pixels already removed during slicing, lower the cutoff in Slice Settings and slice again.

Views sharing a Doom palette retain their indices, including opaque index zero. Other images keep up to 256 sampled colours. For larger colour sets, the palette balances frequency and RGB distance so rare highlights survive. The hull uses the view in which the voxel lies closest to a visible surface. Earlier views win ties.

### Auto align and Fusion

Select the radio button next to the view you want to keep fixed. Choose **Auto align** to search for whole-pixel shifts on the other views. The search leaves mirrored and reused frames fixed. It changes only the registration in the dialog, and applies offsets only when they improve the strict hull's combined silhouette fit at the selected grid limit. Use **Undo alignment** to restore the previous offsets. Check that feet, joints and asymmetric details still correspond. The search assumes the pose, directions, scale and elevation are correct.

Select **Fusion** to experiment with the combined model. At zero inflation, softness and relief, and with no slice marks, the geometry matches the strict visual hull. Colour projection and the extra space around the model can differ. With a single image the starting shape is fully inflated.

| Control | Effect |
| --- | --- |
| Inflation | Mix the hull with rounded depth from the radio-selected view. Start with small steps on thin characters. The other views locate the depth centre of the subject, which can be offset from its pivot. |
| Softness | Round intersections of the two most restrictive silhouettes over 0–4 voxels. Check fingers and thin edges for erosion. |
| Relief | Add up to 3 voxels of depth using brightness in the selected view near the surface. Leave at zero if painted highlights represent lighting. |
| Slice mix | Vary the influence of marked cells from 0 to 100%. At 100% the marked fills and cuts are exact. Pins always apply. |
| Crisp colours / Blend colours | Use the most face-on visible sample, or average visible colours weighted by the surface normal and map the result back to a project swatch. |

Fusion works on a fixed grid. At its edges, oblique views or a thick inflated shape can be clipped. For a camera-local result use **Inflate**. Occluded pixels cannot paint over nearer surfaces. Interior cells and surfaces with no visible sample take colours from nearby occupied neighbours. An entirely unseen island gets a fallback swatch. Inspect the fallback count and rotate the preview before accepting. **Reset fusion sliders** preserves the slices and alignment.

### Author a section

1. Choose **Edit slices** in Fusion. The canvas looks down from +Z, with +X right and +Y up. Set the zero-based Z layer. The preview shows the current reconstruction with your marks drawn on top.
2. Paint **Fill** to add solid cells or **Cut** to carve holes. Use **Inherit** to return cells to the solver. Enable **Pin** before painting to protect marks from the Slice mix slider. The editor keeps 32 undo steps per session.
3. To replace a whole section, choose **Import mask** and select a PNG matching the displayed width × height, up to 4 MiB. Alpha below 128 cuts a cell. Alpha of 128 or higher fills it. Pin also applies to imported marks. Repeat on any Z layers, leaving unprovided sections free.
4. **Apply slices** updates the 3D preview. Registration and grid controls stay fixed while slices exist so that edits keep their coordinates. To realign, use **Edit slices → Clear all → Apply slices**. Cancel discards pending section edits.
5. **Save setup** preserves registration, method, sliders, colour mode and marked slices in a version 2 setup up to 3 MiB. **Load setup** also accepts version 1. Keep your original sheets and any custom slice recipes. Opening a voxel project preserves the resulting geometry and colours independently of the source files.

### Check reconstruction locally

Run the [verification script](qa/verify-reconstruction.mjs) without arguments for Kestrel. Add local game paths as below. Optional `--left sheet.png` or `--right sheet.png` arguments exercise five-view turnarounds. The [baseline and fusion comparisons](../../docs/spritejank-2.0/planning/RECONSTRUCTION_REFERENCES.md) explain the scores and limits. The browser tests in `qa/reconstruction.cjs` and `qa/fusion.cjs` create synthetic sheets and exercise both builds.

```sh
node prototypes/workspace/qa/verify-reconstruction.mjs \
  .local/games/freedoom-0.13.0/freedoom2.wad \
  .local/games/flare-1.15-sprites/mods
```

## Export a sprite

Choose **File → Export Sprite (PNG)** or **Menu → Export Sprite (PNG)** on a narrow screen. The preview starts at 256 × 256 with viewport shading. Choose **Exact palette** to preserve the model colours, including any custom project palette. The checkerboard marks transparent pixels. Pick a square preset or enter any width and height from 1 to 2,048 pixels.

**Current** uses the selected viewport’s angle and roll. A named angle overrides it for this export alone. The whole committed model fits inside the frame with its proportions intact, centred independently of zoom and pan. Slices, guides, cursors, selection highlights and pending edits are excluded. Apply a pending edit before exporting to include it. Tiny details may disappear in smaller frames.

In the Command Line, `export sprite` opens the preview. Providing dimensions downloads the PNG directly.

| Command | Output |
| --- | --- |
| `export sprite 2048 2048` | Selected camera with shading |
| `export sprite 512 256 front palette` | Front view in the project palette |
| `export sprite 96 96 current palette` | Selected camera with its roll and exact colours |

Named views are front, back, left, right, top, bottom and orbit. Each export is a single transparent PNG. **File → Save** preserves the editable project. **Export JSON** keeps its existing snapshot format. The file reader accepts projects and snapshots up to 80 MiB.

## Use the construction grid

**View → Grid and snap** or the **Grid** button in Tool Settings changes the construction plane and spacing. Auto passes through the 3D cursor. Move the cursor to change depth. Each viewport has its own grid visibility toggle. Hiding the grid keeps placement available.

| Camera | Plane | Fixed coordinate |
| --- | --- | --- |
| Front (−Y), Back (+Y) | XZ | Cursor Y |
| Right (+X), Left (−X) | YZ | Cursor X |
| Top (+Z), Bottom (−Z), Orbit | XY | Cursor Z |

Force XY, XZ or YZ to work on the same plane from different angles. An edge-on plane has no unambiguous pick. Rotate the camera or choose Auto. Off requires an existing surface. An active slice takes priority. Use `view right` for +X. The legacy `view side` command remains valid.

Spacing can follow zoom or brush width, or use 1, 2, 4, 8 or a custom whole number of voxels. Every eighth interval is heavier. **Snap step** sets the pointer increment in empty space and the default step for Scale. Surface picking and keyboard nudges of the ghost keep single-voxel precision.

## Examples and reference images

- **File → Examples** opens the starter cube or Kestrel. Open `Workspace.html#kestrel` to start directly with the robot, as the reconstruction tests do.
- **Help → Tutorials → Reference Alignment** opens the shifted Kestrel side image. Set its Y offset to +3 to restore the silhouette match.
- **File → Import Reference Image (PNG)** accepts images up to 512 × 512 pixels and 4 MiB. Each pixel maps to one grid cell. Choose Front (X × Z), Side (Y × Z) or Top (X × Y). Use the image button in Front, Right or Top view to show the guide. Set opacity to 100% to see its own colours. A guide alone adds no voxels to a hand-built scene.
- The **Empty** grid fits guides up to **128 × 128** on every plane. It already uses the whole cell budget. For a larger guide, choose **New project from PNG** or start with **Custom** dimensions that leave enough room on the chosen plane.
- If the image is larger than the chosen plane, **Grow grid and import** expands only the necessary axes. Voxels and other guides keep their positions. One Undo restores the previous grid and guide. **New project from PNG** starts an empty project with the image at native size and up to 16 layers of depth. It uses fewer layers if needed to stay within 2,097,152 cells.
- When the current project cannot grow within that budget or uses Kestrel’s fixed 32 × 20 × 48 reconstruction, only the new-project option is available for oversized images. Masks that fit Kestrel still drive its solver. Use the Reconstruction workspace to select images, edit masks and adjust offsets.

## Project palettes

Choose **Edit → Project Palette**, the palette icon in **Colour**, or **Menu → Project Palette** on small screens. The project stores 1–256 named RGB swatches. Slot 0 represents empty space. All 256 Doom PLAYPAL entries are paintable, with file indices 0–255 corresponding to project slots 1–256.

- **Edit a swatch** with the colour picker, six-digit hex field or name field. **Apply** updates every voxel using that slot, across all views. Add or remove swatches with the plus and trash buttons. Replacing a palette or removing a swatch matches existing colours to their nearest RGB values. The changes in one Apply are a single Undo step. Cancel discards the draft.
- **Palette source** offers the original project palette, Kestrel, Doom PLAYPAL and colours extracted from a reference. The Doom preset uses [Freedoom Phase 2 bank 0](../../docs/spritejank-2.0/PROVENANCE.md), credited in the offline notices. Kestrel’s live reconstruction uses 12 colours. Changing that count requires opting into an editable scene with guides. Undo restores live reconstruction.
- **Import** reads GIMP GPL, JASC PAL or raw RGB PAL/LMP (first 768-byte bank) up to 256 KiB. Select one or more PNGs to extract a shared palette for a sprite set, with the same per-image limits as reference guides and up to 2,097,152 pixels combined. Extraction keeps unique colours in first-seen order. If there are more than 256, it uses the 256 most frequent, breaking ties by first appearance. **New project from PNG** selects extraction by default. Growing an existing grid keeps its project palette.
- **GPL** exports the displayed palette with names. **LMP** requires exactly 256 swatches and writes one PLAYPAL bank. Both export the current draft without applying it.

New PNG guides retain the decoded RGBA pixels separately from the indexed mask. Palette changes leave the guide's original colours intact. The mask and palette extraction use pixels with alpha of at least 128. A manual mask stroke changes the corresponding guide pixels too. Project saves, recovery and JSON snapshots preserve this data. Earlier projects still open with their indexed masks. Reimport the source PNG to recover colours discarded by an older importer.

| Command | Result |
| --- | --- |
| `palette` | Open the editor |
| `palette set 8 #FF8844 Copper` | Edit colour and optional name for slot 8 |
| `palette preset doom` | Switch to Doom PLAYPAL. Use `kestrel` for the starter palette |
| `palette extract front` | Build a palette from the Front reference. Also accepts `side` or `top` |
| `colour 256` | Select the last swatch of a 256-colour project |

## Customize the interface

Choose **View → Compact interface** for shorter bars, window headers and tools. The same preference lives under **Settings → Interface → Interface density**. Comfortable is the default. Compact density preserves the current tile arrangement, including Four views. Small displays switch to a single-screen layout independently of that preference.

**View** controls the status bar and optional top-bar buttons across all workspaces. The status bar starts visible. Click its storage indicator for details about what the browser saves. If storage fails while the bar is hidden, a temporary warning appears.

| Optional buttons | Default | Always available from |
|---|---|---|
| Export JSON | Hidden | File → Export JSON |
| Search commands | Hidden | View → Search commands… or Window → Command List |
| Undo and Redo | Hidden | Edit → Undo or Redo |

On small screens **Menu** contains the File and Edit actions. **View** also offers fullscreen, a desktop maximize toggle and **Restore interface defaults**. Restoring those defaults leaves your workspace layouts and input settings intact.

**View → Customize status bar…** opens **Settings → Status Bar**. The default fields are voxel count, active tool, ghost coordinates and storage state. Each can be hidden. Enable engine status, model dimensions, edited voxel count, active colour, cursor coordinates or FPS individually. FPS measures browser animation frames because the voxel renderer redraws on demand. Narrow screens allow sideways scrolling.

**Edit → Settings** opens a searchable dialog with Interface, Status Bar, Viewport, Commands, Controls and Storage. On compact screens use **Menu → Settings**. **Apply** saves changes across categories. **Cancel** discards the draft. Right-click menus for workspace tabs and model canvases are off by default. Enable them in **Interface**. A custom mouse binding takes priority on a canvas.

## Choose a command target

In Four views, click the **Front** title or camera controls. Its angle selector turns orange. Hover over **Right** and move to a tool. Press **/** and type `zoom 150`. Front zooms to 150% and Right stays at its own scale unless navigation is linked. The ghost preview still follows the pointer.

Each workspace remembers its selected camera. Click a window title or canvas, use that viewport’s controls, cycle with **V**, or use the **Target viewport** selector on the Command Line. If the camera is unavailable, the editor uses a visible viewport. With all views closed, workspace and model commands remain available.

## Find or enter a command

- **Ctrl/Cmd + K**, **View → Search commands…** or **Window → Command List** opens an independent, searchable window. Try “how do I change the brush size”. Star favourites, select a command to use it, or click syntax or an example to insert it in the Command Line. History and Macros each have their own windows.
- **/** or **View → Enter command…** focuses the existing Command Line, reveals its tab if hidden, or opens a temporary one-line prompt. Inside a text field **/** types a slash.
- With input focused, use the arrow keys to select one of up to five suggestions, **Tab** to complete, **Enter** to run and **Escape** to cancel. **Up** on an empty line recalls a previous command. Use **Down** to move forward again.

Use **Settings → Commands** or the **…** menu on the line to choose placement. **Quick** opens on demand and closes after success. **Anchored** places a persistent line below the editor, even with the status bar hidden. **Docked** uses a movable window that you can group or split. All three use one draft and command history. Closing the docked window returns to Quick. The desktop and small-screen layouts remember placement separately for each workspace.

Try these commands individually. The selection example assumes the original SJ2 Cube. The reference command needs a registered front guide.

| Try this | Result |
|---|---|
| `tool add` | Activate Add in all views |
| `brush size 3` and then `brush shape sphere` | Use a three-cell diameter sphere |
| `view orient 1 -1 1` | Snap to the front-right-top corner |
| `view roll right` | Rotate the selected camera 90° clockwise |
| `cursor 8 8 8` | Set the persistent cursor in grid coordinates |
| `erase connected` and then `ghost at 8 8 8` | Preview the connected colour at that cell in every view |
| `ghost apply` | Apply the active tool at the preview point or, without a preview, at the 3D cursor |
| `mirror x on` | Reflect edits across the grid’s X midpoint |
| `view front` and then `reference 50` | Show the registered front image at 50% opacity |
| `zoom 150` | Zoom the target camera and its linked peers |
| `slice y 5` or `slice off` | Limit editing to one plane or return to the full volume |
| `select box 4 4 4 19 19 19` | Select all 4,096 voxels in the starter cube using inclusive bounds |
| `workspace new "Armour"` | Create a tab from the current template |
| `controls` | Open the active input profile |

Enter one command at a time. The parser accepts registered operations and validated parameters. The command line cannot execute scripts or system commands.

**Window → Command History** records up to 150 recent actions in this session. **Window → Undo History** tracks undoable changes to the model. To make a macro, tick replayable entries in Command History, give the sequence a name and click **Save as macro**. One step makes an alias. Use **Window → Macros** or type `@name` to run it in the current view. Steps run in their original order and use the current model and settings. For precise cell edits include the tool and its parameters before commands such as `voxel add 4 5 6`. Freehand drags are summarized in the log and cannot be replayed. **Esc** stops subsequent steps. Completed model edits can be undone individually.

## Configure inputs

Open **Settings → Controls** or press **Ctrl/Cmd + ,** in the default profile. Start with Default, Keyboard, Mouse, Touch, Blender, Photoshop or Gamepad. The last three offer alternate mappings. Switching the keyboard, mouse, touch and controller buttons on or off creates any desired combination. The interface remains accessible if all canvas inputs are disabled.

Search by command name or key. Click **+** on a command to add another binding. Conflicting inputs require a choice before reassignment. Editing a preset creates a custom copy. Duplicate, rename, reset, delete or export custom profiles. **Import profile** validates the JSON and keeps existing profiles intact.

| Device | Starting controls |
|---|---|
| Keyboard | Move the ghost with arrows, change depth with Page Up/Down, press Enter to apply or P to place the cursor. V cycles cameras. Tab cycles visible canvases, or handles during a transformation. Shift + Tab leaves the canvas. Alt + arrows orbits and Shift + arrows pans outside a transform. |
| Mouse | Click or drag with the active tool. In the Mouse preset, right-drag orbits and middle-drag pans. In Default, middle-drag orbits. The wheel zooms at the pointer. |
| Touch | Tap to apply, drag to paint or use Select to orbit. A second contact cancels a pending stroke. Drag two fingers to pan or pinch to zoom. |
| Gamepad | Opt in with the Gamepad profile or its device toggle. The left stick and D-pad move the ghost. The right stick orbits. Pad0 applies, Pad2/3 undo and redo outside precision controls, Pad6/7 zoom outside transforms, Pad8 opens Controls and Pad9 opens the Command Line. |

The controller adapter reads browser-exposed buttons 0–16 and signed directions on axes 0–3. Other peripherals require a compatible browser input or an adapter. New actions belong in [commands.js](commands.js). Device names, gesture validation and preset bindings live in [input-profiles.js](input-profiles.js). [use-commands.js](use-commands.js) dispatches commands to the current editing session or a specific viewport. The renderer handles continuous gesture phases and picking.

## Set up a workspace

The three initial tabs are **Layout** for a large model view with editing tools, **Reconstruction** for aligning images and **Four views** for working from several angles. Each workspace has its own arrangement. They all edit the same project and share the active tool, brush, colour, selection, 3D cursor and undo history.

1. Click **+** beside the tabs to create a workspace from any of those templates, **Single viewport** or **Sprite Processor**. To start from an arrangement you have customized, use the active tab’s chevron and choose **Duplicate workspace**. This copies the panels, cameras and links. Both tabs still edit the same model.
2. Double-click a tab to rename it. Drag tabs to reorder them or use **Move left** and **Move right** in the tab menu. With a tab focused, use the arrow keys, Home or End to switch workspaces.
3. Click the icon beside a panel title to change its type in place. Choose **3D Viewport** to make another view. The other panels can appear once per workspace. **Swap** trades places with a panel that is already open.
4. **Reset to template** restores the active tab’s original arrangement and cameras. **Delete workspace** removes that tab. Both ask for confirmation and preserve the model. The last workspace cannot be deleted.

## Try the shared cursor and ghost

1. Choose the **Four views** tab. The four cameras look at one editable model. The left **Tools** panel controls all four.
2. **Shift-click** a voxel to place the orange and white 3D cursor. You can also choose **3D Cursor** (C) and click, or type exact X, Y and Z coordinates in **Window → 3D Cursor**. With **Select** (1), click a cell to mark it in cyan and use **Move cursor to selection** to snap the cursor there.
3. Choose **Add** (2) and hover over the grid or a visible face in Front. The ghost shows the same target in Orbit, Right and Top. Compare the coordinates below each view or open **Window → Ghost Voxel** for the target and affected cell count. Dashes mark an obscured preview. Red dashes mark an invalid placement. An arrow points toward a cursor or target outside the current framing.
4. Move the pointer into Right. That camera now supplies the target. The tool stays on Add and the 3D cursor stays where you placed it. Leaving the model canvases clears the ghost.
5. Click to apply the preview. **Erase** (3) and **Paint** (4) affect occupied cells. Add fills empty cells. Drag to apply a continuous stroke. A single Undo reverses the whole stroke.

The brush, colour, cursor and selection are shared across views. Navigating the camera, moving the cursor and previewing a cell leave both the model history and JSON export unchanged.

## Edit voxels

Choose a tool in **Tools** and edit its parameters in **Tool Settings**. Pick a swatch in **Colour**. Each window opens separately from **Window**. Closing a window keeps its values and the current tool active. These shortcuts refer to the Default profile.

- **[** and **]** step through 1, 3, 5 and 7 cell brushes. Choose Cube or Sphere. Combine X, Y and Z mirrors. A slice limits edits to its plane, so mirroring across its fixed axis is disabled.
- **Eyedropper** (I) or Alt/Option-click samples a colour and activates Paint. **Fill** (G) starts in Paint mode and follows face-connected cells of the sampled colour.
- **Select** (1) offers Single, Box and Cube in Tool Settings. **Line** (L) and **Rectangle** (R) start in Add mode. Drag or choose two endpoints. Use a slice for precise depth.
- In any of the six axis views, use the image button to toggle the registered reference and adjust opacity. Front, Right and Top use the corresponding image, while Back, Left and Bottom show its reverse. Kestrel can still display an excluded image for comparison. Orbit hides the overlay. The image stays aligned during zoom and pan. The viewport menu toggles the navigation gizmo.

## Select precisely

Start with **Select** and choose a mode in **Tool Settings**. Replace, Add, Subtract and Intersect determine how a new selection combines with the current one. The cyan overlay marks the selection in every view.

| Mode | Default shortcut | What to do |
| --- | --- | --- |
| Single | 1 | Click one occupied cell. |
| Box | M | Drag a rectangle across the screen. This selects visible surfaces. **Select through** includes hidden voxels whose centres project inside the rectangle. |
| Cube | Shift+C | Drag or pick opposite corners of a volume. Adjust its six faces from any view or enter Position and Size. The dimensions can differ. |

For a precise three-dimensional selection, draw in Front, then adjust the depth handle in Right. Use the numeric fields for a face viewed edge-on. An active slice restricts the selection to that layer. A Cube can include empty margins. Position is the minimum XYZ corner, Size counts cells, and Anchor chooses the end or middle that stays fixed when resizing. Centre keeps the lower middle cell fixed when an even size changes to an odd size.

## Preview and apply a change

Move, Rotate and Extrude offer a **Selection** target that adjusts the box and selects the occupied voxels within its new bounds. The model stays untouched. The default **Voxels** target changes the actual material and the selected cells travel with the edit. Scale always edits voxels. Use **Cube Select** to resize just the selection.

| Tool | Default shortcut | Controls |
| --- | --- | --- |
| Move | Shift+M | Drag an axis arrow or a square between two axes. Enter an XYZ offset for exact placement. |
| Rotate | Shift+R | Drag a ring in quarter-turn increments, tap for +90°, or choose X, Y or Z and a signed angle. Positive angles follow the right-hand rule about the world axis. |
| Extrude | Shift+E | Choose a signed face. Positive distances pull the outermost selected cell in each column outward, copying its colour. Negative distances push inward, removing selected layers only. |
| Scale | Shift+S | Drag a square handle to grow or shrink one axis, type an exact size in voxels, or use a 1–4× multiplier. |

**Scaling by one voxel.** Select the model and press **Shift+S**. With **Step** set to 1, tap the X handle or press + beside **Size X** to grow a 16-voxel edge to 17. Press − to shrink it. **Grid** follows the Snap step in View → Grid and snap, which starts at 1. The same step applies to handles, size buttons, label drags and arrow or D-pad adjustments. Numeric entry and the keypad always take the exact desired size. **Anchor** fixes the minimum, centre or maximum of the original occupied bounds.

**Factor ×** sets a whole multiple of the original size along one axis. **Uniform ×** changes all unlocked axes together. A dash means the current size has no matching whole multiplier or the axes differ. Each preview samples the original selection at the nearest voxel centres and keeps palette colours. Shrinking can remove thin details. Check the preview before applying. A resize that would remove every selected voxel is blocked.

Click or tap handles to step, drag to adjust, or use the fields, label drags and −/+ buttons in Tool Settings. Orange shows the proposed result. A red preview or error prevents Apply if a destination would overwrite other material, cross the active slice or leave the grid. Check the change in any viewport before choosing **Apply** in Tool Settings or the selected viewport footer. A committed model change takes one Undo step. **Cancel** or Escape discards the preview while keeping the selection. Press Escape again to clear it. Camera rotation lock leaves the handles active.

**Keyboard.** Focus a canvas. Arrows and Page Up/Down position the ghost before selecting the two corners with Enter. During a move they adjust the preview relative to the chosen view. Tab cycles handles. An explicitly chosen axis constrains movement and a chosen face expands or shrinks its side. Shift+arrows use four times the current step for movement. Type a number during a voxel transform or open the keypad with Shift+N. Enter accepts the number, then Enter applies the preview. The Blender profile maps G, R, E and S to Move, Rotate, Extrude and Scale. The default profile keeps R for Rectangle and G for Fill.

**Gamepad.** In the Gamepad profile, press the right stick to cycle Single, Box, Cube, Move, Rotate, Extrude and Scale. Use the D-pad or left stick for movement, LB/RB for depth and A to set the corners. Before a transform, Y cycles selection operations and X toggles Select Through in Box. During a transform, Y cycles handles, RT accelerates adjustments, X opens the keypad, A applies and B cancels. LT switches Selection/Voxels in Move, Rotate and Extrude. On the keypad use the D-pad and A to select keys, X to backspace, Y for the next field and B to close. Choose **Use** to stage the number.

### Command Line and macros

Each line below is a separate command. On the starter cube, this selects a 2 × 2 × 2 corner, previews it two cells to the left and commits the move.

```text
select cube 4 4 4 2 2 2
selection info
move x -2
transform preview
transform apply
```

| Command | Effect |
| --- | --- |
| `select box 4 4 4 5 5 5` | Select a volume by two inclusive corners. This preserves the original command. |
| `select cube 4 4 4 2 2 2` | Select the same volume by origin and dimensions. |
| `select through on`, `select marquee 4 4 4 5 4 5` | Project two positions into the targeted camera and use its screen rectangle. |
| `selection operation subtract` | Combine subsequent picks using replace, add, subtract or intersect. |
| `selection count`, `selection bounds`, `selection info` | Inspect the current selection. |
| `selection move x 2`, `selection expand z+ 4`, `selection shrink y- 1` | Preview shifting a region or adjusting one face. |
| `selection resize 4 6 8`, `selection set 4 4 4 7 9 11` | Stage new dimensions or exact inclusive bounds. |
| `move 2 0 -4`, `rotate z 90`, `extrude z+ 3` | Stage a voxel edit. Prefix with `selection` to adjust the box. |
| `scale size 17 16 16`, `scale by x -1`, `scale by 1 0 -2` | Set exact dimensions or add signed voxel counts to the original dimensions. |
| `scale 2`, `scale x 2`, `scale 2 1 3` | Multiply the original dimensions uniformly or by axis. |
| `transform anchor centre`, `transform step 2`, `transform handle x` | Set the anchor, step or active handle. Scale keeps its own step. Use `transform step grid` to follow the grid again. |
| `transform preview`, `transform apply`, `transform cancel` | Inspect, commit or discard the current proposal. |

Each staged command replaces the previous proposal. Include **transform apply** between successive edits in a macro. The existing `rotate cw`, `rotate ccw`, `rotate 180` and Flip shortcuts still commit immediately relative to the selected view.

## Erase, paint or add with a shape

Choose **Erase** (3 or E), then choose **Mode** in **Tool Settings**. Picking Erase again returns to Brush.

| Mode | What it erases | Command |
| --- | --- | --- |
| Brush | A continuous stroke using the current brush size and shape | `erase brush` |
| Line | Occupied cells along a line between two endpoints | `erase line` |
| Rectangle | A filled rectangle on the first face or active slice, one cell deep | `erase rectangle` |
| Connected colour | The clicked voxel and matching neighbours reached through shared faces | `erase connected` |
| Matching colour | Every voxel of the sampled colour in scope, including disconnected and hidden patches | `erase matching` |

Both colour modes match the palette slot of the voxel you click. Two slots with identical RGB values count as different colours. To remove a patch from just one face of the SJ2 cube, enable the corresponding slice first. Then use Box Select to narrow the area further if needed. An active selection limits both Erase and Paint. Connected colour cannot cross unselected cells. With Mirror enabled, a connected erase only starts at a reflected point if its colour matches the original. Matching colour already includes every match in scope.

You can also choose **Line** or **Rectangle** and set **Operation** to **Add**, **Paint** or **Erase**. Add places new voxels beside a face. Paint and Erase act on the occupied face. **Fill → Erase** is the same as **Erase → Connected colour**. The command equivalents include `line paint`, `rectangle erase` and `fill erase`.

Hover or drag to preview the affected cells and count in all four views. Red marks cells to erase. Each completed edit takes one Undo step. On the command line, enter one command per line. For example, on the starter cube try `erase rectangle`, `voxel erase 7 4 9`, `ghost at 15 4 13`. Check the preview of 45 cells, then enter `ghost apply` to commit or press Escape with the canvas focused to cancel. For a macro, record the mode and both coordinate commands, such as `line paint`, `voxel line 7 4 9`, `voxel line 15 4 9`.

## Flip a selection or slice

Choose **Edit → Flip Horizontal** or **Flip Vertical**. The same buttons appear in **Tool Settings** when you select voxels or enable a slice. The letters beside the icons show which world axes the buttons will flip. You can also run `flip horizontal` and `flip vertical` from the Command Line.

- A selection takes priority. It flips within the bounds of the selected voxels, including gaps. The selection follows the moved voxels. If a move would overwrite an unselected voxel, the editor stops and leaves the model intact.
- With no selection, a flip reflects the entire active slice about the grid centre. Other layers stay untouched. Each flip is one undo step. Brush mirror settings have no effect on flips.
- The selected viewport determines horizontal and vertical. Rolling that view by a quarter turn swaps the axes. Orbit uses the nearest grid axes, as keyboard movement does. Use a straight-on view for precision.

For example, to correct a mirrored underside on layer 4, choose **Bottom (−Z)**, clear any selection and enter `slice z 4`. Use **Flip Horizontal** (X), then `slice off` to inspect the full model.

## Rotate a selection or slice

Select voxels with **Box Select** or enable a slice. Choose **Rotate 90° Clockwise**, **Rotate 90° Counterclockwise** or **Rotate 180°** from **Edit** or **Tool Settings**. The matching commands are `rotate cw`, `rotate ccw` and `rotate 180`.

The selected viewport sets the direction. A clockwise turn viewed from Bottom goes the opposite way to one viewed from Top. An active slice fixes the plane. For an edge-on slice the editor uses Right for X, Front for Y and Top for Z. A box can span several layers and each voxel keeps its depth.

Choose **Edit → Rotation pivot** or use **Pivot** in **Tool Settings**. Making a new selection or changing the slice resets the pivot to its default.

| Pivot | Command | Centre of rotation |
| --- | --- | --- |
| Selection Centre | `pivot selection` | Centre of the selected voxels’ bounding box. The default for a selection. |
| Slice Centre | `pivot slice` | Centre of the full slice grid. The default when only a slice is active. |
| 3D Cursor | `pivot cursor` | The cursor projected onto each layer being turned. The cursor stays put. |

A selection always limits which voxels move, even with Slice Centre or 3D Cursor. The selection moves with the voxels. Each change takes one undo step. A collision with an unselected voxel or a move outside the grid cancels the whole turn.

On a 3 × 2 selection, the centre sits halfway between cells along one axis. The editor snaps the whole shape together and reverses the offset on the next turn. Four quarter-turns restore every cell and colour. For **Slice Centre** on a grid with one odd and one even side, quarter-turns use the lower of the two central cells. Choose **Rotate 180°** for an exact half-turn about the full grid centre. Two snapped quarter-turns can differ from that result by one cell.

## Use the navigation gizmo

The default **Hybrid** combines labelled cube faces with signed XYZ axes. Drag to orbit, click a face or axis for a straight view, click an edge for a diagonal or a corner for an isometric view. Selecting the current face again switches to the opposite side. Right looks from +X and Left looks from −X. Hover or focus the gizmo to reveal Home, flip and 90° roll controls. They remain visible on touch screens. With the keyboard, focus a face or axis, cycle with arrows and press Enter or Space to select. Rotation lock prevents accidental orbit drags.

Set visibility, style, size, corner and opacity in **Settings → Viewport**. The **…** menu on a viewport offers **Navigation gizmo settings…** for that camera. On small screens use **View**. Individual overrides survive reload. **Restore defaults** in the local dialog reconnects that camera to the global settings. Linked cameras keep their own angles and rolls.

## Navigate and arrange panels

- With the default controls, drag with **Select → Single** or the middle mouse button to orbit. With rotation locked, those drags pan. Left-drag still paints, adds, erases, draws shapes or box-selects with the active tool. Shift-drag or Space-drag pans. Scroll to zoom at the pointer. Use the angle menu to jump to any of the six axis views. Each camera keeps its own angle, pan, zoom, lock and grid.
- Press **F** to focus the hovered cell or the cursor if there is no target. The focus button always targets the 3D cursor. Press **Home** to frame the model while preserving orientation.
- To synchronize cameras, click the chain in **Front**, then **Right** and **Top**. The first view sets the zoom percentage and centre. All linked views use the same pixels per voxel, sized to fit the tightest visible panel at 100%. Panning across X in Front also moves Top. Panning along Z moves Right. Focus and framing apply to the linked group. Angles, rotation locks and grids stay independent. Leave Orbit unlinked to inspect the whole model, or add it to the same group. Click a chain again to return that view to its own scale.
- Choose **Window → New 3D Viewport** to add a camera. Drag a title into the centre of another panel to group them as tabs or drop it at an edge to split them. Drag a divider to resize. Double-click a title to maximize it and press Escape to restore.
- Reopen closed panels from **Window**. **Window → Reset workspace** restores the active tab’s template.
- Pin **Alignment** to a reference to keep its offset controls and mask editor available while selecting another preview. Unpin to follow the selection. **Silhouettes** compares reference masks. **3D Occupancy** compares volumes against the original model when available.
- On phones, the top tabs switch workspaces. Use the bottom buttons for common tools and **Windows** for the full list. Command Line, Command List, Command History, Macros, 3D Cursor and Ghost Voxel keep a live model alongside them. Each workspace remembers its compact panel and single camera separately. Choose **Tools → 3D Cursor** and tap the model to place the cursor. Returning to desktop width restores the desktop arrangement and camera links.

## What persists

| To keep | Save | To resume |
| --- | --- | --- |
| The editable model, palette, references and voxel edits | **File → Save** (`.spritejank.json`) | **File → Open**. A generated project contains the voxel result. It omits the source sheets, solver setup and candidate scores. |
| Sheet cuts, pivots and labels | **Save recipe** (`.slices.json`) for each sheet | Reopen the same source and use **Load recipe**. |
| Registration, method, fusion settings and marked slices | **Save setup** (`.reconstruction.json`) | Reopen the same sheets, restore their cuts and choose **Load setup**. Keep the original source files with these recipes. |

When local storage is available, the browser remembers the tab order, active workspace and Kestrel cursor position. Each tab retains its panel groups, sizes, maximized panel, pinned reference, cameras and links. The first run imports the previous active layout and any separately saved layout, leaving both original records intact. Existing layouts gain the new windows as inactive tabs alongside their former parent. Any previously docked Colour and Tool Settings windows keep their positions. Closing a migrated window keeps it closed after reload. Storage for a standalone HTML file can depend on the browser and file location. If saving fails, the layouts remain usable until the page closes or reloads.

Profiles, favourites, saved macros and reference display settings also use local browser storage. Undo history stays in the open project. Changing panels or switching workspaces preserves edits.

**File → Open Recent** lists up to eight named local snapshots and separate recovery copies. An unsaved voxel project change queues a local update after 350 ms of inactivity. Recovery excludes sheet edits and reconstruction setups. Each editor tab has its own recovery slot. Returning to the editor offers the latest unsaved copy. Recover it and choose Save As to keep a file. The trash icon removes a browser copy after confirmation and leaves files on disk alone.

Storage uses IndexedDB with a local storage fallback. If both fail, recent projects are held in memory until the page closes. Clearing browser data, moving the offline file or closing a tab before a write completes can make recovery unavailable. Keep a saved file for work you want to retain.

## Build and check

The [sparse storage plan](../../docs/spritejank-2.0/planning/SPARSE_WORKSPACE.md) covers the planned 512³ default and the checks required before the UX atlas.

Use the [Gate 1 prerequisites](../gate1/README.md#build-and-verify), including the verified Froxel worker and WASM, the locked web dependencies, Node, Python 3 and Playwright. From the repository root run

```sh
python3 -B prototypes/gate1/build.py --workspace
node --test prototypes/gate0/qa/contract.test.js prototypes/gate1/qa/*.test.js prototypes/workspace/qa/*.test.js
for suite in prototypes/workspace/qa/*.cjs; do
  [ "$suite" = prototypes/workspace/qa/ui.cjs ] && continue
  node "$suite" || exit 1
done
```

The builder stages the shared editor and the workspace entry together in a temporary directory. The output under `prototypes/workspace/dist` includes the standalone file and a static site. The browser check exercises both variants in Chromium, serving the static files under a simulated subpath. The document checks exercise first-voxel placement, custom dimensions, Clear and Undo, saving, reopening, recovery, invalid files and editable references. They use real downloads and uploads plus simulated native picker handles. Other checks cover menu defaults, settings, layout migration, storage failure, command targeting, profile imports, macros, workspace restoration, all three Command Line placements, view targeting, gizmo interaction, rolled voxel picking, rendered scale, linked cameras, shared ghost previews, reference alignment, exported voxel edits and Undo. Touch is emulated and gamepad data is simulated. Physical devices and other browser engines still need review.
