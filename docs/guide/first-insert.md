# Your first insert

This walks through one insert from measuring to exporting. It takes about five minutes.

## 1. Measure the drawer

Measure the **inside** of the drawer: width (left to right), depth (front to back) and height (from the floor to the lowest thing the insert must pass under, such as the drawer above or a lip). Measure at the narrowest point; drawers are rarely square.

You don't subtract anything yourself. The plugin leaves a gap on every side and below the top (the [clearance](settings.md#fit-and-clearance)).

## 2. Start a design

On **Home**, type the drawer's width, depth and height into the **New design** boxes, check the **Printer bed** boxes (they start at your Settings bed), give it a name, and press **Create**. The button shows about how many tiles to expect. The other settings come from **Settings** on Home.

Or pick one under **Start from an example**:

| Example | Drawer (W × D × H, mm) |
|---|---|
| Cutlery tray | 380 × 300 × 60 |
| Junk drawer | 450 × 480 × 80 |
| Spice rows | 400 × 480 × 70 |
| Bits and drivers | 560 × 420 × 50 |
| Desk stationery | 300 × 380 × 60 |

An example opens as a new design of your own, with the example's own settings and a 256 × 256 bed: set your bed in the **Design** tab. Change its size to your drawer: dividers placed in % move with it, and dividers placed in mm stay where they are.

> **Screenshot needed:** `screenshots/home.png`. Home with a few saved designs under **Your designs** and the five examples showing.

Your designs are listed under **Your designs**. Every change saves itself.

## 3. Lay out compartments

The editor opens on the **plan**: the drawer seen from above, front at the bottom.

- **Add a divider**: drag in from an edge of the plan, or select a compartment and use **Split** in the panel (columns or rows, how many parts, equal, by ratio, or at a position in mm).
- **Move a divider**: drag it, or type its position in the panel.
- **Remove a divider**: select it and press Del.
- **Undo and redo**: Ctrl+Z and Ctrl+Y.

Select a divider to set its own height, add a finger notch, or decide whether the tiles may be cut along it (**Tile seam**: Auto, Split or Joined).

> **Screenshot needed:** `screenshots/editor-plan.png`. The editor on the plan with one divider selected, the Selection panel showing its position, height, notch and tile seam.

![Plan of the cutlery tray: each tile in its own colour](img/plan-cutlery-tray.svg)

## 4. Check it in 3D

Switch to **3D** to see the tray as it will print. **Explode tiles** pulls the tiles apart so you can see where they split.

> **Screenshot needed:** `screenshots/editor-3d.png`. The editor in 3D with **Explode tiles** on, for the cutlery tray example.

## 5. Check the tiles

The tiles bar lists every tile, each with its own export button. If a tile can't fit your bed, or something else is off, the tile, compartment or divider with the problem shows in the bar; click it to read what's wrong, and press **Fix** when there is one. See [FAQ and troubleshooting](faq.md#problems-in-a-design).

The tiles fit the bed set in the **Design** tab, so set it to your printer before you export (or set it once in **Settings** on Home, for every new design).

## 6. Export

Press **Export** (or a tile's own export button in the tiles bar). Pick the tiles (all of them, or click tiles on the small plan) and choose what else to save:

- **Assembly map**: a picture of which tile goes where, for when there are several.
- **Design file**: the design as JSON, to keep or share. Open it later with **Open design file…** on Home.

Files are named after the design and the tile's row and column, counted from the front left: `Cutlery tray_r1c1.stl`, `Cutlery tray_r1c2.stl` and so on, plus `Cutlery tray_map.svg` and `Cutlery tray.json`. A one-tile design gives just `Cutlery tray.stl`. Characters other than letters, digits, spaces, `_`, `-` and `.` in the design's name become `_` in file names. Everything downloads as one zip named after the design, which lands in your Downloads folder.

> **Screenshot needed:** `screenshots/export.png`. The Export panel open: the mini plan with all tiles picked, and **Assembly map** and **Design file** toggles.

Then unzip it, load the STLs into OrcaSlicer's Prepare tab and slice them. See [Printing tips](printing.md).
