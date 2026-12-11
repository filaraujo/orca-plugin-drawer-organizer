# Your first insert

## 1. Measure the drawer

Measure the **inside** at the narrowest point: width, depth, and height up to whatever the insert must clear. Don't subtract anything; the plugin adds [clearance](settings.md#fit-and-clearance).

## 2. Start a design

On **Home**, fill in **New design** and press **Create** (it shows the expected tile count). Or pick one under **Start from an example**: it opens as your own copy with a 256 × 256 bed, so set your bed in the **Design** tab.

Designs save as you go and are listed under **Your designs**.

## 3. Lay out compartments

The **plan** shows the drawer from above, front at the bottom. Everything works with a tap and a drag: tap a compartment, a divider or a gap, and its actions pop up above it in a small bar. The panel on the right (a sheet at the bottom on a phone) has the same actions and the settings. Tap empty space, or ✕, to clear the selection.

Each printed **piece** is its own box with four walls. Where two pieces meet, the **seam** is two walls back to back; a seam can't be dragged, and where its two pieces can be joined or merged, a tap on it selects it: **Join** prints them as one, **Merge** (when they share a full edge) makes them one compartment. Inside a piece, a **divider** is one wall.

- **Add a divider**: select a compartment and press **Split into columns** or **Split into rows** in the bar (two equal parts), or use **Split** in the panel for more parts or a size.
- **Move a wall**: drag a divider, whatever is selected, or type its **Position**. To move a piece's own wall, select one of its compartments: each of the piece's four walls shows a grip. Drag a grip and only that wall moves; a piece back to back with it is pushed or pulled along, and nothing else moves. Drags snap onto a wall in line within 4 mm, and a dark tag shows where it is.
- **Resize a compartment**: select it and type its **W** or **D** under **Size**. Its right (or back) wall moves, or the one you pick in the picture beside the boxes; a piece's own wall moves as its grip does.
- **Merge compartments**: select the divider between them and press **Merge** (or Del). It's offered only when the result is a rectangle.
- **Separate a piece**: select a divider that runs right across its piece and press **Separate**: it becomes a seam, and the piece two. **Join**, offered right after, makes them one again.
- **Leave a gap**: drag a piece's grip away from a wall with no piece against it: an empty, hatched gap opens, where nothing is printed (a gap under 5 mm closes). Tap the gap to **Fill** it with a new piece, or to **Grow** a piece beside it over it.
- **Undo / redo**: Ctrl+Z / Ctrl+Y (⌘ on Mac).

![The plan with three pieces and a gap selected: the action bar offers Fill and Grow](img/planner-gap.png)

A piece too big for your bed is split for you along an **auto seam**, drawn like any other seam. Each part is a printed piece with its own grips; dragging one never makes the auto seam a seam you set.

![Plan of the cutlery tray: compartments joined by a shared wall in one colour, those split by a seam in different colours](img/plan-cutlery-tray.svg)

## 4. Check it in 3D

**View in 3D**, then **Explode tiles** to see the splits.

## 5. Check the compartments

The strip under the plan has a card for each printed piece, in its colour, lettered from the front left (A, B, C…). Compartments joined by a shared wall print as one piece and share one card. Tap a card to outline its piece on the plan and read its size, height and number of compartments; the strip never changes the selection. A red card has a problem: click it to read it; press **Fix** if offered. See [FAQ](faq.md#problems-in-a-design).

## 6. Export

Press **Export**, pick tiles, and under **Also save** add the **Assembly map** or **Design file**. You get one zip in Downloads, with each tile named by its piece's letter and its number in that piece (`Cutlery tray_A.2.stl`). Load the STLs into the Prepare tab. See [Printing tips](printing.md).
