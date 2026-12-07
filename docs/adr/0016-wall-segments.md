# Wall segments: a stretch of a wall moves on its own

Status: accepted, records the code at 0.17.0. Issues: #146 (#148, #149, #150, #151, #152, #156, #162). Prototype variant B.

## Context

A divider used to be one straight wall. Users wanted one stretch of it, the part between two compartments, set deeper or shallower than the rest (a longer slot for knives beside a short one for spoons) without adding a compartment. The layout tree ([ADR 0002](0002-compartment-layout-tree.md)) only holds straight dividers, and colour, tiles, the strip and export all assumed rectangular compartments.

## Decision

- **Model** (#148, `src/core/segments.ts`). A divider is cut into **wall segments** wherever a wall meets it from either side, so each segment borders one compartment on each side and is keyed by that pair, `low|high` (`c4|c6`). Only moved segments are stored, as `dividers[].segments: [{ cells, offset }]`, mm toward the high side. The tree is unchanged: offsets ride on the divider, move with it, and are ignored while their compartments don't face each other. A moved segment makes the compartment it moves into **notched** (`Compartment.parts`, its bounding box stays `x/y/w/d`) and the divider **stepped** (`DividerBox.pieces`: segments joined by **jogs** where walls meet it).
- **Schema 2.** Adding the field bumps `schemaVersion` to 2 with an identity migration, so an older app refuses the file instead of saving it back straight ([ADR 0011](0011-persistence-and-schema-evolution.md)).
- **The core holds the 5 mm minimum here** ([ADR 0001](0001-design-model-and-validation.md)). Each segment has a `range` of allowed offsets, or none when locked:
  - it leaves at least 5 mm on both sides, measured to the far wall's own moved segments, and at least 5 mm of any wall its jog trims;
  - a wall's end segment where it meets a divider stays in line (moving the whole wall does that soundly);
  - walls meeting it from both sides less than a wall apart lock the segments beside them;
  - a segment under 5 mm long is locked, and its neighbours can't step away from it past it on a shared compartment (#156);
  - ends within rounding of each other count as one, so no sliver reads as 0 mm of room (#162);
  - even inside the ranges, a move that splits a compartment in two or pinches one under 5 mm is a problem.
- **Geometry and tiles** (#149). A stepped divider is built piece by piece; jogs in line with a crossing seam are doubled like the seam's walls; a finger notch sits on the wall as built; junction finishes go in every inside corner of a notched floor. A seam may run along a stepped divider only if each moved segment stands at least wall + tile gap off its line: on the line it doubles as usual, where a segment moved away the cut is a floor seam. Forced floor seams keep clear of moved segments ([ADR 0004](0004-tile-planning.md), [ADR 0005](0005-geometry-and-finishes.md)).
- **Selecting** (#150, variant B, `src/app/wallpick.ts`). A click on a wall selects the full wall, as before. A second click on the selected wall, without dragging, narrows to the segment under the pointer, hinted while hovering. The Selection tab's **Segment / Full wall** switch, shown only on walls with more than one segment, goes either way. If an edit removes the selected segment, the selection widens to its wall. A seam divider never narrows (#167): every click selects the wall of the printed piece on the side clicked (its segments bordering that piece), which drags or is typed as one, every segment by the same offset, inside a range probed on the layout. **Piece wall / Full wall** switches to the whole divider; a piece that borders all of it gets the full wall.
- **Moving** (#151, `src/app/segmove.ts`). A selected segment drags on its own, snapped to 0.5 mm and held inside its range, or is typed: **Position**, or the **Size** across it of the compartment on either side. A locked segment's fields are disabled and a note says why (held in line by other walls, too short, no room). **Line up with wall** puts a segment back; **Line up all segments** on a full wall clears them all. A move the layout refuses snaps back and says why. Pressing another segment of a selected wall widens to the full wall and drags the whole divider.
- **Showing notches** (#152, `src/app/floorshape.ts`). Every view draws, colours, outlines and picks a notched compartment by its floor parts, never its bounding box, and draws a stepped wall piece by piece: plan, 3D, Home thumbnails, export mini plan. A compartment and its neighbour across a moved segment share that wall, so they share a colour ([ADR 0006](0006-colour-follows-the-printed-piece.md)). A notched compartment's size is a range along the notched axis (`200 × 108–148`) on its plan label and Selection header; a strip card shows its piece's outline, a range only where that outline steps ([ADR 0007](0007-bottom-strip.md)).

## Consequences

- No new layout node: removing a divider or splitting a compartment works on the tree as before. `splitCell` hands a moved segment to the part facing it; `removeDivider` lines up the segments beside the merged compartments.
- Compartment **Size** still moves a full wall ([ADR 0002](0002-compartment-layout-tree.md), #134); only a segment's own Size rows move a segment.
- A property test of 3000 random layouts with moves inside `range` must stay free of problems, overlaps, touching compartments and slots under 5 mm, so a range change that lets one through fails the build.
