# Settings

Each design has its own settings (editor **Design** tab). **Settings** on Home sets the defaults for new designs. Sizes in mm.

## Drawer

**Drawer, inside**: see [measuring](first-insert.md#1-measure-the-drawer).

## Fit and clearance

![Front section: clearance, wall, floor, divider drop and height](img/diagram-fit.svg)

| Setting | Default | |
|---|---|---|
| Clearance X / Y / Top | 1 / 1.5 / 2 | Gap to the drawer: sides, front and back, top. |
| Gap between tiles | 0.2 | Room between tiles at a seam. |

Too tight: raise the clearance. Loose: lower it.

## Printer bed

![Bed margin and the gap between tiles](img/diagram-bed.svg)

| Setting | Default | |
|---|---|---|
| Size | 256 × 256 | Tiles are cut to fit it, turned 90° if needed. |
| Margin | 5 | Kept free on every edge for brim and purge. |

## Walls

| Setting | Default | |
|---|---|---|
| Thickness: Wall / Floor | 1.6 / 1.2 | Walls and dividers / floor. |
| Corner radius | 3 | Rounds the outer corners. |

| Corner radius 0 | 10 |
|---|---|
| ![Square corners](img/corner-a.png) | ![Rounded corners](img/corner-b.png) |

## Dividers

| Setting | Default | |
|---|---|---|
| Height | Full | **Full** stops dividers *Drop* below the rim; **Custom** sets one height. |
| Drop | 5 | |
| Finger notch W / D | 25 / 50 % | Width, and depth as a share of height. |
| Junctions | Round, 2 | Divider-to-wall corner: None, Chamfer or Round. |

A divider's own panel overrides height and notch.

![A divider seen from the side: notch width and depth](img/diagram-notch.svg)

| Junctions: None | Chamfer | Round |
|---|---|---|
| ![Square inside corners](img/junction-none.png) | ![Chamfered inside corners](img/junction-chamfer.png) | ![Rounded inside corners](img/junction-round.png) |

## Finish

| Setting | Default | |
|---|---|---|
| Floor fillet | None | **Scoop** rounds floor-to-wall so things slide out. |
| Top edge | Flat | **Chamfer** or **Round**, 0.6 by default, up to half the wall. |

| Floor: None | Scoop |
|---|---|
| ![Flat floor](img/scoop-a.png) | ![Floor with a scoop](img/scoop-b.png) |

| Top edge: Flat | Chamfer | Round |
|---|---|---|
| ![Square top edges](img/edge-none.png) | ![Chamfered top edges](img/edge-chamfer.png) | ![Rounded top edges](img/edge-round.png) |

## Per compartment

Select a compartment to set its **Size**: **W** and **D**, shown when a wall can move. The right (or back) edge moves; to move another, click its side of the picture beside the boxes. Every compartment keeps at least 5 mm. A size that would move a tile seam so another compartment drops under 5 mm, or that the seams keep moving away from, is refused with a message. Beside a tile seam the size is the one inside the seam's double wall, dotted as in the plan. A divider placed by % gets a fixed mm position when you type a size.

The wall **W** or **D** moves is teal on the plan, and the compartments that change with it are hatched. On a seam, only that piece's wall moves: a gap opens beside it, or it closes up to its neighbour. A size a neighbour blocks says so: pick the other wall or free up space.

## Per wall

Tap a wall to select it; drag any wall to move it, whatever is selected. A **divider** shows its length, which way it runs (*Front to back* or *Left to right*), its **Position** in mm, its **Height** (**Full**, the design's divider height, or **Low**, half of it) and its **Finger notch** (**None** or **Centre**). **Merge** removes it and joins the compartments either side (only when that makes a rectangle); **Separate** makes it a seam (only when it runs right across its piece). The drawer's own walls can't be picked: they're set in **Design › Walls**.

A **seam** is two walls back to back, one per piece; the panel names both pieces. **Join** makes them one piece (only when they line up), its seam a divider. Drag one of its walls to move that piece's wall alone; with **Lock split walls** on, the walls along it move together.

An **auto seam** is where a piece too big for the bed is cut, drawn like any other seam: two walls back to back. Hover it on the plan, or select it, to tell it from a seam you made. **Make it a seam**, or drag it, and it becomes a normal seam.

A **gap** is empty space, hatched, not printed. **Fill with new piece** prints a piece there; **Grow** stretches a piece beside it over all of it, where that stays a rectangle.

Drags snap to 0.5 mm, and onto a wall in line within 4 mm (a dashed guide shows it). A drag stops where a compartment would keep less than 5 mm, and says so.

**Line up all segments** puts a wall's moved stretches back in line. Moving the whole wall takes its moved stretches along.

### Crossings

Where two walls meet a third in line, one from each side, the dividers cross. A divider is **locked** when it runs straight through every crossing on it: it drags as one line, and a small teal chain sits a quarter of the way along it. **Break** (in the bar, or **Lock** off in the panel) makes it stop at each crossing, the wall it meets running through instead, and each part moves on its own; a tap on one selects only that part. The lock never moves a wall. Across a seam the seam always runs through.
