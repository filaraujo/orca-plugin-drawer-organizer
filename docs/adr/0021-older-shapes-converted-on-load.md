# Older shapes converted on load: straight walls, rectangles, no legacy editing

Status: accepted, records the code at 0.29.0. Issues: #266, #278 (after #264). Supersedes [ADR 0016](0016-wall-segments.md), the crossing cuts and part settings of [ADR 0002](0002-compartment-layout-tree.md), and the gaps on a tree of [ADR 0017](0017-pieces-seams-and-gaps.md); amends [ADR 0011](0011-persistence-and-schema-evolution.md).

## Context

The editor no longer makes stepped walls (#202 removed the last control), L-shaped or notched compartments (#264), merged cells, crossing cuts or part settings (#181, #188), or gaps on a tree of splits (#214 made gaps free pieces). Files still carry them: v2 files, and v3 files saved before #264. The plan code kept a large part of itself (notched drawing and Size rows, segment and part drags, cut crossings, tree-gap growing) only for those files. Stepped walls should not be possible (owner decision).

## Decision

- **On load, any schema version** (`openDesign`, `src/core/persist.ts`): #264's split makes every compartment a rectangle (`rectangularLayout`), then `straightLayout` (`src/core/straighten.ts`) rebuilds any tree holding a moved segment, merged cell, crossing cut or part settings as a tree of splits from where its compartments stand. Every wall stays where it is and every compartment keeps its id and box; only the grouping changes.
- **The rebuild** cuts each box along every straight wall running all the way across it (a step at a crossing becomes rows first, each row parted at its own position). Where both ways can, a pair a crossing cut joins runs through first (a flip), then a wall that already ran through, then the old tree's axis. Untouched subtrees are taken as they are. Each old divider's id, height, notch and seam go to the new divider running along most of it; the other pieces take new ids with its height and seam, its one notch staying on the divider keeping its id. Settings of a part (#188) go to the divider along that part. A cut pair whose heights, notches or seams differ can't be one wall: it stays two and the crossed divider runs through. A rebuilt split keeps each old position that still fits, else stores ratios where any of its walls was a ratio (they keep scaling with the drawer), else mm.
- **What can't be rebuilt** (a pinwheel, or an L #264 couldn't split) opens with its walls put back in line and its merges undone; the app's toast names the compartments that changed shape. Owner decision: such files are not kept as they were.
- **Gaps on a tree** open as a free root (`toFree`, ADR 0018).
- **Editing code for these shapes is gone** (#278). `computeLayout` still lays out segment offsets and merged cells, for the load path only.

## Consequences

- Old files open as designs the editor can make, so the plan, tile planner and 3D view need no legacy branches.
- A rebuilt tree can differ from what the person built (divider ids, grouping, ratio versus mm); compartments and walls are where they were.
- Rare files (about 1 in 100 random stepped v2 designs, one checked-in repro) change shape on open.
