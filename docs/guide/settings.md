# Settings

Each design has its own settings (editor **Design** tab). **Settings › General** on Home sets the defaults for new designs. Sizes in mm. Each section below is a card there. **Copy from a design…** takes every section from a saved design, and **Reset** puts every section back to the defaults.

## Drawer

**Drawer, inside**: see [measuring](first-insert.md#1-measure-the-drawer).

## Fit and clearance

![Front section: clearance, wall, floor, divider drop and height](img/diagram-fit.svg)

| Setting | Default | |
|---|---|---|
| Clearance X / Y / Top | 2 / 2 / 0 | Gap to the drawer: sides, front and back, top. |
| Seam gap | 0.2 | Room left at every seam, between two tiles or two pieces. |

Too tight: raise the clearance. Loose: lower it.

## Printer bed

![Bed margin and the seam gap](img/diagram-bed.svg)

| Setting | Default | |
|---|---|---|
| Size | 256 × 256 | Tiles are cut to fit it, turned 90° if needed. |
| Margin | 5 | Kept free on every edge for brim and purge. |

## Walls

| Setting | Default | |
|---|---|---|
| Thickness: Wall / Floor | 1.6 / 1.2 | Walls and dividers / floor. |
| Seam walls | Full | Each piece's wall at a tile seam. **Full**: a whole wall each, so the seam is twice a divider. **Half**: half a wall each, so the two back to back are as thick as a divider. |
| Corner radius | 3 | Rounds the outer corners. |

| Corner radius 0 | 10 |
|---|---|
| ![Square corners](img/corner-a.png) | ![Rounded corners](img/corner-b.png) |

## Dividers

| Setting | Default | |
|---|---|---|
| Height | Full | **Full** stops dividers *Drop* below the rim; **Custom** sets one height. |
| Drop | 5 | |
| Finger notch | U | Shape seen from the side: **U** (straight sides, round bottom), **Cove** (flat floor, sides leaning out) or **Catenary** (a hanging chain, narrowing to the middle). |
| Notch size W / D / R | 50 / 20 % / 10 | Width, depth as a share of height, and the radius rounding the lips where the notch meets the wall top (smaller on a divider whose notch is too small for it). |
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
| Top edge | Flat | **Chamfer** or **Round**, 0.6 by default, up to half the wall (a quarter with **Half** seam walls). Finger notches get it too, on the edges facing a compartment. |

| Floor: None | Scoop |
|---|---|
| ![Flat floor](img/scoop-a.png) | ![Floor with a scoop](img/scoop-b.png) |

| Top edge: Flat | Chamfer | Round |
|---|---|---|
| ![Square top edges](img/edge-none.png) | ![Chamfered top edges](img/edge-chamfer.png) | ![Rounded top edges](img/edge-round.png) |

## Per compartment

Select a compartment to set its **Size**: **W** and **D**, shown when a wall can move. The right (or back) edge moves; to move another, click its side of the picture beside the boxes. Every compartment keeps at least 5 mm. A size that would move a tile seam so another compartment drops under 5 mm, or that the seams keep moving away from, is refused with a message. Beside a tile seam the size is the one inside the seam's double wall, dotted as in the plan. A divider placed by % gets a fixed mm position when you type a size.

The wall **W** or **D** moves is teal on the plan, and the compartments that change with it are hatched. On a piece's own wall, the wall moves as its grip does: a piece back to back with it is pushed or pulled along, or a gap opens or closes. The size you type is the size built.

## Per wall

Tap a divider to select it; drag any divider to move it, whatever is selected. Seams can't be dragged: a piece's own walls move by their grips (select a compartment). A tap on a seam selects it, or the part of it between two pieces where it parts more than two. A **divider** shows its length, which way it runs (*Front to back* or *Left to right*), its **Position** in mm, its **Height** (**Full**, the design's divider height, or **Low**, half of it) and its **Finger notch** (**None** or **Centre**). A centre notch shows its **W** (width, mm) and **D** (depth, % of the divider's height): type one to give this divider its own size, clear it or tap **Reset** to follow Design again; the shape and lip radius always come from Design. **Merge** removes it and joins the compartments either side (only when that makes a rectangle); **Separate** makes it a seam (only when it runs right across its piece). The drawer's own walls can't be picked: they're set in **Design › Walls**.

A **seam** is two walls back to back, one per piece. Right after **Separate**, the panel names both pieces and **Join** makes them one piece again (only when they line up), its seam a divider; **Merge** is offered only when the two pieces share a full edge. A seam keeps its height and finger notch however its pieces move. Its **Finger notch** cuts one notch per compartment along it, through both walls, each centred on that compartment's length of the seam; a compartment takes none where a divider from the other side meets the seam inside its length.

An **auto seam** is where a piece too big for the bed is cut, drawn like any other seam: two walls back to back. Its parts are printed pieces, each with its own grips; once they line up again, they are one piece and the cut is planned afresh.

A **gap** is empty space, hatched, not printed. **Fill with new piece** prints a piece there; **Grow** stretches a piece beside it over it, where it runs into no other piece.

Drags snap to 0.5 mm, and onto a wall in line within 4 mm (a dashed guide shows it). A drag stops where a compartment would keep less than 5 mm, and says so.

**Line up all segments** puts a wall's moved stretches back in line. Moving the whole wall takes its moved stretches along.

### Crossings

Where two walls meet a third in line, one from each side, the dividers cross. No wall is locked to another: each moves on its own. A divider cut at a crossing is two walls; a tap on one selects only that part. Across a seam the seam always runs through.
