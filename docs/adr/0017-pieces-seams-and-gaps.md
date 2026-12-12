# Planner: pieces own their walls, seams are two walls, gaps are empty

Status: accepted, records the code at 0.24.0. Issue: #202. Prototype: the "Planner Interactions" artifact linked from the issue. Its gaps on a tree are superseded by [ADR 0021](0021-older-shapes-dropped-on-load.md).

Superseded at 0.25.0 by [ADR 0018](0018-free-rectangle-pieces.md) (#214): pieces move as free rectangles, seams are inert and nothing is locked.

## Context

The 2D planner had hidden state: the same click or drag did different things depending on the selection (a second click placed a divider, edge bands stepped a wall, a crossing click regrouped the tree). And it treated a tile seam as one shared wall, though each printed piece prints with its own: shrinking one piece resized its neighbours.

## Decision

- **Model** (`src/core/planner.ts`). A **piece** is the compartments joined by dividers that aren't seams (`planPieces`). Every piece must be a rectangle and every seam must part two pieces (`allRectangular`); an edit that breaks either is refused. The layout tree is unchanged ([ADR 0002](0002-compartment-layout-tree.md)): ops restructure it and **pin** every other divider at the line it stood on (`pinLayout`), so only the walls meant to move do. A ratio divider that has to move is stored in mm.
- **Gaps.** An empty cell (`Cell.empty: true`) is a gap: nothing printed. Every divider beside one is a tile seam. The tile plan ignores gaps when fitting, and a tile holding only gaps isn't built or exported (`GenerateResult.layout.gaps` lists them, [ADR 0004](0004-tile-planning.md)). Additive field: no schema bump; an older app reports the unknown field's layout as is.
- **Moving a piece's wall** (`movePieceWall`). Moving off its neighbour (or the drawer's wall) wraps the piece with a gap at least 5 mm wide, wall face to wall face (`MIN_GAP`); moving into a gap beside it moves the divider between them, and closing it drops the gap. It stops at a neighbour, and before any of its compartments gets under 5 mm (`MIN_PIECE_PART`). A seam with `lock: true` on its divider moves as one wall instead. **Fill** drops `empty`; **Grow** closes the gap from a piece beside it, only where the piece is one tree node there (so the result is a rectangle).
- **Join / Separate / Merge.** Join sets a seam back to Auto; Separate sets a divider (or the whole line joined across crossings) to Split; Merge removes a divider with one compartment each side. Each only where the rectangle rules hold, else disabled with a reason. An auto seam offers Join as a Split one does, no Make it a seam first; where Auto alone can't make the two pieces one, Join merges them as Merge does (#283).
- **Lock on a line.** A divider is locked when it runs through every crossing on it ([ADR 0016](0016-wall-segments.md)); Lock joins it across each, Break stores a crossing cut (or drops the join) so it stops there. Lines are locked by default: a crossing an edit or a drag makes starts joined (`joinNewCrossings`). Join clears a seam's lock. No crossing marks: a chain a quarter of the way along a locked line, in the middle of a locked seam.
- **Interaction** (`src/app/plan.ts`, `src/app/actionbar.ts`, `src/app/editor.ts`). A tap selects a compartment, divider, seam, gap or auto seam; any wall drags as a whole; on a seam the press's side picks the piece's wall. Actions show in an icon-only ring pill over the selection and as named buttons in the panel. Removed: crossing marks and clicks, edge bands, Alt-drag, Shift-click multi-select and its Merge, the ghost divider. The strip is read-only. Under 760 px the panel is a bottom sheet.

## Consequences

- Pieces that aren't one tree node, or a gap the tree can't hold beside a piece's wall, block the move ("Blocked by a neighbour").
- Stepped walls and notched compartments from older designs still load and build; the planner no longer makes new ones.
