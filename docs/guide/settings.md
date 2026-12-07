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

Select a compartment to set its **Size**: **W** and **D**, shown when a wall can move. The right (or back) wall moves; to move another, click its side of the picture beside the boxes. Every compartment keeps at least 5 mm. A size that would move a tile seam so another compartment drops under 5 mm, or that the seams keep moving away from, is refused with a message. The wall that moves is teal, with a teal band along it inside the compartment on the plan, and the compartments that change with it are hatched. Beside a tile seam the size is the one inside the seam's double wall, dotted as in the plan. A divider placed by % gets a fixed mm position when you type a size.

## Per divider

Select a divider to set its **Position** (mm or %), **Height**, **Finger notch**, and **Tile seam**: **Auto**, **Split** (always cut here) or **Joined** (never). See [Where the tiles are cut](how-it-works.md#where-the-tiles-are-cut).

## Per wall segment

A wall segment is the stretch of a divider between two walls that meet it, so it has one compartment on each side. Click a divider to select the full wall, then click it again to select the segment under the pointer; while the full wall is selected, the segment a click would pick is hinted. **Select**: **Segment** / **Full wall** in the Selection tab switches between them, and so does a click on another segment of the wall.

A tile seam divider (two walls back to back between printed pieces) never narrows to a segment. A click on it selects the wall of the piece on the side you click, all of that piece's stretch of the divider, and dragging it or typing its **Position** moves that whole stretch together. **Select**: **Piece wall** / **Full wall** switches to the full divider, for its height, notch, seam or removal.

A selected segment moves on its own: drag it, or type its **Position** or the **Size** across it of the compartment on either side. The divider steps around it, and the compartment it moves into is notched, sized as a range (`200 × 108–148`). Moves stop where a compartment would keep less than 5 mm; outside that the field says the range (*Between a and b mm*).

Some segments can't move, and the panel says why and points to the full wall:

- **Held in line where other walls meet it**: it is a wall's end where that wall meets another divider, or walls meet it from both sides out of line.
- **Too short to move on its own**: it is under 5 mm long. The segments beside it can't step away from it either.
- **No room to move**: any move would leave a compartment under 5 mm.

**Line up with wall** puts a segment back in line; on the full wall, **Line up all segments** puts every one back. Moving the full wall takes its moved segments along.
