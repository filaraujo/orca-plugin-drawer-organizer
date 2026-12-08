# Your first insert

## 1. Measure the drawer

Measure the **inside** at the narrowest point: width, depth, and height up to whatever the insert must clear. Don't subtract anything; the plugin adds [clearance](settings.md#fit-and-clearance).

## 2. Start a design

On **Home**, fill in **New design** and press **Create** (it shows the expected tile count). Or pick one under **Start from an example**: it opens as your own copy with a 256 × 256 bed, so set your bed in the **Design** tab.

Designs save as you go and are listed under **Your designs**.

## 3. Lay out compartments

The **plan** shows the drawer from above, front at the bottom.

- **Add a divider**: drag in from an edge, or select a compartment and use **Split**.
- **Move**: drag it or type its **Position**. **Remove**: Del.
- **Resize a compartment**: select it and type its **W** or **D** under **Size**. Its right (or back) wall moves, or the one you pick in the picture beside the boxes; the compartments on the other side of that wall, hatched in the plan, give up or take the difference.
- **Merge compartments**: Shift-click them, then press **Merge**. The walls between them go; an L-shaped result is one notched compartment. They must be side by side, on one printed piece (set the tile seam between two pieces to **Joined** first). Its Size rows move the walls of its notch, its W or D measured beside the wall that moves. A click in it places a divider across the part under the pointer; one side stays in it, the other becomes a compartment of its own.
- **Move one edge of a compartment**: select the compartment and drag the teal band along that edge. Only that edge moves; where other walls meet the wall, it steps. Alt-drag moves the whole wall. See [Per compartment](settings.md#per-compartment).
- **Undo / redo**: Ctrl+Z / Ctrl+Y (⌘ on Mac).

Select a wall (a click always takes all of it) to set its height, **Finger notch** and **Tile seam**.

![Plan of the cutlery tray: compartments joined by a shared wall in one colour, those split by a seam in different colours](img/plan-cutlery-tray.svg)

## 4. Check it in 3D

**View in 3D**, then **Explode tiles** to see the splits.

## 5. Check the compartments

The strip under the plan has a card for each printed piece, in its colour, lettered from the front left (A, B, C…). Compartments joined by a shared wall print as one piece and share one card. Click a card to select the whole piece on the plan and read its size, height and number of compartments. A red card has a problem: click it to read it; press **Fix** if offered. See [FAQ](faq.md#problems-in-a-design).

## 6. Export

Press **Export**, pick tiles, and under **Also save** add the **Assembly map** or **Design file**. You get one zip in Downloads, with each tile named by its piece's letter and its number in that piece (`Cutlery tray_A.2.stl`). Load the STLs into the Prepare tab. See [Printing tips](printing.md).
