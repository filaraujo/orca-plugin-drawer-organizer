# Compartment layout tree

Status: accepted, records the code at 0.7.2; crossing links, cuts and flips (#178, #179, #181) record the code at 0.20.0. Rules: [inventory §2](../business-logic-inventory.md#2-compartment-layout) (L1–L12).

## Context

Users cut the tray's inner region into **compartments** by adding **dividers**, then resize the drawer, move dividers and remove them. Positions must survive a resize, and colours and selections must not jump when the layout changes.

## Decision

- The **layout** is a tree: a cell (compartment `c<n>`) or a **split** along x or y with n ≥ 2 children and n − 1 dividers `d<n>` (L1, `src/core/layout.ts`).
- Divider positions are measured in *free space*, the length minus the dividers' own thickness, either as `{mm}` or as `{ratio}`. Ratios keep equal parts equal when the drawer is resized; `mm` wins when both are present (L2, L11). A ratio may carry an optional `plusMm`, a fixed length added to it (u = ratio × free + plusMm); only a crossing flip writes it, when regrouping leaves a ratio that no longer scales alone, so equal columns stay equal after a resize (#179).
- Positions rise strictly inside (0, free); ids are unique (L3).
- Ids are stable: splitting keeps the old id on the first part, new cells and dividers take the highest existing number + 1, so gaps left by removals are never refilled (L4, L11). Removing a divider merges its two neighbours into one empty cell with the first one's id, and a split left with one child collapses (L5). A divider can be removed only when both its sides are single cells (L6) and moves only between its neighbours (L7).
- Split controls (Equal 2–12, At mm, Ratio a:b) and mouse placement (edge zones, 4 mm snapping, 0.5 mm grid) refuse parts under 5 mm (L8, L9); a split preview shows the divider centrelines before they are placed (L10). That minimum is a UI rule, not a core one (see [ADR 0001](0001-design-model-and-validation.md)), except for moved wall segments, where the core holds it (#148, [ADR 0016](0016-wall-segments.md)).
- **Crossings** (#178, #179, `src/core/crossings.ts`). Where two dividers end in line at a third, one from each side, the tree lets only one wall run through: the parent, the divider the other two end at. Each crossing has a state, held by the tree's shape and that divider's links and cuts, so it is kept while the walls move apart and come back, and rides along when the divider is dragged:
  - **—** or **|**, the parent's own axis: the parent runs through and the pair are two walls. This is what a split or a drag makes, so a new crossing keeps the wall that stood still running through.
  - **+**: a **crossing link**, `dividers[].links: [[low, high]]` on the parent. The pair still ends at it in the tree but moves as one (`joinedWall`, `moveJoinedWall`, `joinedWallRange`). Joining or breaking moves no wall.
  - The other axis: the pair runs through. A **flip** regroups the tree so the pair becomes one divider (the low one's id and settings, both's segments and links) and the old parent is cut in two (the low part keeps its id, the high part takes a new one, the notch stays on the part with the wall's middle). Positions keep their mm or ratio kind, with `plusMm` where a ratio needs it, and no compartment moves. Where the tree can't regroup that way (the walls don't nest, the pair's heights or seams differ, or a segment moved beside the crossing would end up at a wall's end), a **crossing cut**, `dividers[].cuts: [[low, high]]` on the parent, says so instead: the pair moves as one and the parent's parts either side move on their own as groups of its segments (`wallParts`).
  - Across a tile seam (a divider set to Split, or one the tile plan cuts) the seam always runs through, so a crossing there is only joined or not, and a stored cut is ignored.
  - Cycling a crossing (— → | → +, `cycleCrossing`) is how the parent is chosen: running the other wall through flips the parent in the tree where it can regroup and cuts where it can't; joining (+) and breaking a link leave the tree as it is.
- A selected compartment's **Size** (W, D) moves one of its walls, the right / back one by default, within L7 and the 5 mm minimum; the typed size is the seam-shrunk one shown, and a ratio divider it moves becomes `{mm}` (L12, #134). Since #180 it moves only that compartment's **edge**: where the wall runs on past the compartment, its segments there, stepping the wall ([ADR 0016](0016-wall-segments.md)).

## Consequences

- Compartment colours depend on id stability ([ADR 0006](0006-colour-follows-the-printed-piece.md)).
- Merging drops anything nested inside the two neighbours, which is why removal is limited to single-cell sides.
- `links`, `cuts` and `plusMm` are optional, so there is no schema bump ([ADR 0011](0011-persistence-and-schema-evolution.md)). Old designs load with no links; an older app loads a file with links and treats the joined walls as separate walls, with the same geometry. Validation reports a malformed pair (not two distinct ids, listed twice either way round, naming a divider not in the tree), and `removeDivider` drops pairs naming a divider that is gone.
- A flip renames: the pair's high divider merges into the low one, and the parent's high part gets a new id. Ids stay unique and never refilled (L4).
- The code calls a compartment a `cell` (`Cell`, `cellId`, `cellcolors.ts`); JSON ids keep the `c` prefix. See [GLOSSARY.md](../../GLOSSARY.md).
