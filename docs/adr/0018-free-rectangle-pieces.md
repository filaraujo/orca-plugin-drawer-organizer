# Free-rectangle pieces: walls push and pull only the pieces they touch

Status: accepted, records the code at 0.25.0. Issue: #214. Prototype: branch `prototype/no-seam-drag`. Supersedes [ADR 0017](0017-pieces-seams-and-gaps.md) and the crossing links of [ADR 0002](0002-compartment-layout-tree.md).

## Context

Under #202 a printed piece's wall moved inside the layout tree. A tree of splits can't hold every arrangement of rectangles (a pinwheel round a gap), so a wall often moved more than it should, or not at all ("Blocked by a neighbour"). Locks (Lock / Break, chain marks, seam locks) were added to explain which walls moved together, and seams could be dragged from either side. The owner tested a prototype where pieces are free rectangles and found it simpler.

## Decision

- **Model** (`src/core/free.ts`, schema v3). The root split may carry `free`: one box per child, the lines round it (a wall's centre, or the drawer's inner face). Each child is a piece with its own unchanged layout tree, laid out in its box's floor. The root's own `dividers` are empty. Gaps (where no box stands) and the walls between pieces, or beside a gap, follow from the boxes (`freeParts` in `src/core/layout.ts`); every such wall is a seam and parts the pieces it sits between (`DividerBox.apart`).
- **Ids and settings.** The root stores `walls`: each wall's id, height and notch, named by the pair it sits between (a compartment of each piece, or a gap's id); two rectangles meet along one stretch at most, so the pair names one wall. `seam: "auto"` marks the tile plan's cut between two printed pieces of what was one piece. It stores `gaps` too, each by the box it had; a gap laid out takes the id of the stored gap it overlaps most. So a seam keeps its id, height and notch when the layout turns free and through later drags, and a selected gap stays selected.
- **Turning free.** A tree stays a tree until a piece's wall is dragged (`toFree`): the tree is taken apart at the walls between the printed pieces (seams and the tile plan's cuts), each keeping its divider's id and settings (a part's, #188, where it has them). v1 and v2 files load unchanged.
- **Settling.** Every edit of a free root ends settled (`settleLayout`): a piece holding a seam (after Separate) is parted there; two pieces an auto seam parts that make a rectangle together are one piece again, that wall a divider of its tree, so the tile plan cuts afresh when the bed or sizes change; walls and gaps are stored as laid out.
- **Moving a wall** (`pushPieceWall`). Only a printed piece's own four walls move, by a grip shown when one of its compartments is selected; dividers inside it get none. The wall goes where it is dragged. A piece it runs into, or one back to back with it, is pushed or pulled the same amount; one that can't follow stays and a gap opens. No moved wall, the dragged one or a pushed one, stops short of a wall that stays by less than a gap (`MIN_GAP`, 5 mm): it closes onto it instead. It stops at 5 mm per compartment (`MIN_PIECE_PART`) and at the drawer. A drag never changes a divider's kind. No wall is pulled into line with another by the model: in-line snapping is the plan's (#212).
- **Size.** W and D on a piece's own wall move it the same way; the size typed is the size built (a seam's side is half a wall and half a tile gap short, `sizedWallLine`). The plan marks that wall teal on its grip and hatches the pieces it pushes.
- **Seams are inert.** They can't be selected or dragged and show no cursor, hover or tooltip; floor seams too.
- **No locks.** No Lock or Break, no lock switches, no chain marks. Crossing links and older seam locks are dropped whenever the editor takes a design in: opened, edited, undone or redone (`withoutLocks` in `apply`), and the next autosave stores it so; crossing cuts and part settings stay.
- **Gaps and seams.** Fill makes a free gap a piece, the walls round it keeping their ids and settings (`fillFreeGap`). Grow stretches a piece beside it up to its far side where it runs into no other piece (`growFreePiece`). Join makes two pieces one where they make a rectangle (`joinFreeWall`). Merge and Separate work in a piece's tree as before, then settle.
- **Tiles** (`planLayoutTiles` in `src/core/index.ts`). Each free piece is planned on its own, its tiles half a tile gap short on every side that isn't the drawer's, so a pinwheel builds closed tiles. Tiles take `r<row>c<col>` ids on the grid of all their corners.
- **Drawer resized.** A Design-tab edit refits a free root (`refitDesign`, `refitFree`): a line on the drawer's far wall stays on it, the others keep their distance from the near wall.

## Consequences

- A free layout opens only in this version or later: v3 makes an older plugin refuse it.
- Free roots and trees share every tree op inside a piece; only ops on whole pieces are new.
- A wall's id is kept by its pair; a wall that loses its pair and later meets another piece gets a new id, with default settings unless it took them from the divider it came from.
