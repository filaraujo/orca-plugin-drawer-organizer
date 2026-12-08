# Wall segments: a stretch of a wall moves on its own

Status: accepted, records the code at 0.17.0. Issues: #146 (#148, #149, #150, #151, #152, #156, #162). Prototype variant B.

Selecting and moving superseded at 0.20.0 by the wall selection redesign, Model 2 (#178: #179, #180, #181, #183): see **Selecting and moving** and **Crossings** below. The model, geometry and notches stand.

## Context

A divider used to be one straight wall. Users wanted one stretch of it, the part between two compartments, set deeper or shallower than the rest (a longer slot for knives beside a short one for spoons) without adding a compartment. The layout tree ([ADR 0002](0002-compartment-layout-tree.md)) only holds straight dividers, and colour, tiles, the strip and export all assumed rectangular compartments.

## Decision

- **Model** (#148, `src/core/segments.ts`). A divider is cut into **wall segments** wherever a wall meets it from either side, so each segment borders one compartment on each side and is keyed by that pair, `low|high` (`c4|c6`). Only moved segments are stored, as `dividers[].segments: [{ cells, offset }]`, mm toward the high side. The tree is unchanged: offsets ride on the divider, move with it, and are ignored while their compartments don't face each other. A moved segment makes the compartment it moves into **notched** (`Compartment.parts`, its bounding box stays `x/y/w/d`) and the divider **stepped** (`DividerBox.pieces`: segments joined by **jogs** where walls meet it).
- **Schema 2.** Adding the field bumps `schemaVersion` to 2 with an identity migration, so an older app refuses the file instead of saving it back straight ([ADR 0011](0011-persistence-and-schema-evolution.md)).
- **The core holds the 5 mm minimum here** ([ADR 0001](0001-design-model-and-validation.md)). Each segment has a `range` of allowed offsets, or none when locked:
  - it leaves at least 5 mm on both sides, measured to the far wall's own moved segments, and at least 5 mm of any wall its jog trims;
  - a wall's end segment where it meets a divider stays in line (moving the whole wall does that soundly);
  - walls meeting it from both sides less than a wall apart, out of line, lock the segments beside them; walls meeting it in line (a crossing, #179) never do;
  - a segment under 5 mm long is locked, and its neighbours can't step away from it past it on a shared compartment (#156);
  - ends within rounding of each other count as one, so no sliver reads as 0 mm of room (#162);
  - even inside the ranges, a move that splits a compartment in two or pinches one under 5 mm is a problem.
- **Geometry and tiles** (#149). A stepped divider is built piece by piece; jogs in line with a crossing seam are doubled like the seam's walls; a finger notch sits on the wall as built; junction finishes go in every inside corner of a notched floor. A seam may run along a stepped divider only if each moved segment stands at least wall + tile gap off its line: on the line it doubles as usual, where a segment moved away the cut is a floor seam. Forced floor seams keep clear of moved segments ([ADR 0004](0004-tile-planning.md), [ADR 0005](0005-geometry-and-finishes.md)).
- ~~**Selecting** (#150, variant B)~~ *Superseded by #180.* A second click narrowing to a segment, the hover hint, segment memory, and the **Segment / Full wall** and **Piece wall / Full wall** switches are gone.
- ~~**Moving** (#151)~~ *Superseded by #180*, except that a move the layout refuses still stops and says why, and **Line up all segments** on a wall still clears its segments.
- **Selecting and moving** (#180, `src/app/wallpick.ts`, `src/app/segmove.ts`, `src/app/resize.ts`). A click on an inner wall selects the full wall, every time, and a seam both its walls; dragging or typing its **Position** moves the whole wall. Segments stay the storage for edge moves, reached through the selected compartment instead: a band along each of its **edges** that can move drags only that edge (its segments together, the wall stepping), snapped to 0.5 mm and to an in-line wall within 4 mm, after 2.5 mm of travel; **Alt**-drag moves the whole wall. On a seam divider an edge is the wall of that compartment's printed piece (#167). The Size row's W and D move the edge picked in the wall picker, only that edge (#134). A refused drag stops at the limit: *Can't move it further: a compartment would be under 5 mm.* Plan and 3D mark the same wall (#177).
- **Crossings** (#179, #181, `src/core/crossings.ts`, `src/app/crossingmarks.ts`). Where two walls meet a divider in line from both sides, the plan shows a mark and a click cycles which wall runs through (— → | → +), flipping the parent divider in the tree, cutting it where the tree can't regroup, or joining the pair with a crossing link ([ADR 0002](0002-compartment-layout-tree.md)). A wall joined across crossings is one wall: selected, highlighted and dragged as one (`moveJoinedWall`). A divider cut at a crossing is two walls: a click selects the part clicked (`Selection.part`, its segment keys), and a drag or typed Position moves that part as a group of its segments (`wallParts`); its bin is disabled. A flip carries each divider's moved segments to the divider that now holds them.
- **Showing notches** (#152, `src/app/floorshape.ts`). Every view draws, colours, outlines and picks a notched compartment by its floor parts, never its bounding box, and draws a stepped wall piece by piece: plan, 3D, Home thumbnails, export mini plan. A compartment and its neighbour across a moved segment share that wall, so they share a colour ([ADR 0006](0006-colour-follows-the-printed-piece.md)). A notched compartment's size is a range along the notched axis (`200 × 108–148`) on its plan label and Selection header; a strip card shows its piece's outline, a range only where that outline steps ([ADR 0007](0007-bottom-strip.md)).

## Consequences

- No new layout node: removing a divider or splitting a compartment works on the tree as before. `splitCell` hands a moved segment to the part facing it; `removeDivider` lines up the segments beside the merged compartments.
- ~~Compartment **Size** still moves a full wall; only a segment's own Size rows move a segment.~~ Since #180 compartment **Size** moves only the picked edge, its segments where the edge is part of a longer wall ([ADR 0002](0002-compartment-layout-tree.md), #134).
- A property test of 3000 random layouts with moves inside `range` must stay free of problems, overlaps, touching compartments and slots under 5 mm, so a range change that lets one through fails the build.
