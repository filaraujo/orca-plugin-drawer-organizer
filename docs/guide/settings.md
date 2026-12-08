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

A selected compartment shows a teal band along each edge that can move; the one **W** or **D** moves is stronger, its wall teal, and the compartments that change with it are hatched. Drag a band to move only that edge: where other walls meet the wall, it steps around the compartment (a moved stretch), and the compartment it moves into is notched, sized as a range (`200 × 108–148`). On a tile seam the band moves only that printed piece's wall. Hold **Alt** while you drag to move the whole wall instead. A press moves nothing until it has travelled 2.5 mm, so a plain click on a band only selects (or places a divider there).

## Per wall

Click a wall to select all of it, every time; a tile seam selects both its walls. Drag it to move all of it. The panel shows its length, which way it runs (*Front to back* or *Left to right*, plus *· tile seam*), and its **Position** (mm or %), **Height**, **Finger notch**, and **Tile seam**: **Auto**, **Split** (always cut here) or **Joined** (never). See [Where the tiles are cut](how-it-works.md#where-the-tiles-are-cut). The bin, or **Del**, removes it. The drawer's own walls can't be picked: they're set in **Design › Walls**.

Drags snap to 0.5 mm, and onto a wall in line within 4 mm (a dashed guide shows it). A drag stops where a compartment would keep less than 5 mm, and says so.

**Line up all segments** puts a wall's moved stretches back in line. Moving the whole wall takes its moved stretches along.

### Crossings

Where two walls meet a third in line, one from each side, or meet across a tile seam, the plan marks the **crossing** with a small white square. A bar through it shows which wall runs through: **—** left to right, **|** front to back, **+** both. Click the square to cycle — → | → +. The wall that runs through is one wall: a click selects all of it and a drag moves all of it; the other is two walls that move on their own: a click on one selects only that part, and the panel shows its length. Its **Height**, **Finger notch** and **Tile seam** are that part's own, and the notch sits in its middle. The bin, or **Del**, removes just that part, and the compartments either side become one (notched if they don't make a rectangle); it can't when the part has several compartments on one side, or when the two are different printed pieces. A part can be a **Split** tile seam only where it runs right across the piece being cut; where it can't, the panel says so. Across a tile seam the seam always runs through, so a click only joins the walls across it (+) or parts them. Changing a crossing never moves a wall, and a crossing keeps its state while you drag its walls apart and back. A new crossing, made by a drag or a split, starts with the wall that stood still running through.
