# Compartment layout tree

Status: accepted, records the code at 0.7.2. Rules: [inventory §2](../business-logic-inventory.md#2-compartment-layout) (L1–L12).

## Context

Users cut the tray's inner region into **compartments** by adding **dividers**, then resize the drawer, move dividers and remove them. Positions must survive a resize, and colours and selections must not jump when the layout changes.

## Decision

- The **layout** is a tree: a cell (compartment `c<n>`) or a **split** along x or y with n ≥ 2 children and n − 1 dividers `d<n>` (L1, `src/core/layout.ts`).
- Divider positions are measured in *free space*, the length minus the dividers' own thickness, either as `{mm}` or as `{ratio}`. Ratios keep equal parts equal when the drawer is resized; `mm` wins when both are present (L2, L11).
- Positions rise strictly inside (0, free); ids are unique (L3).
- Ids are stable: splitting keeps the old id on the first part, new cells and dividers take the highest existing number + 1, so gaps left by removals are never refilled (L4, L11). Removing a divider merges its two neighbours into one empty cell with the first one's id, and a split left with one child collapses (L5). A divider can be removed only when both its sides are single cells (L6) and moves only between its neighbours (L7).
- Split controls (Equal 2–12, At mm, Ratio a:b) and mouse placement (edge zones, 4 mm snapping, 0.5 mm grid) refuse parts under 5 mm (L8, L9); a split preview shows the divider centrelines before they are placed (L10). That minimum is a UI rule, not a core one (see [ADR 0001](0001-design-model-and-validation.md)), except for moved wall segments, where the core holds it (#148, [ADR 0016](0016-wall-segments.md)).
- A selected compartment's **Size** (W, D) moves one of its walls, the right / back one by default, within L7 and the 5 mm minimum; the typed size is the seam-shrunk one shown, and a ratio divider it moves becomes `{mm}` (L12, #134).

## Consequences

- Compartment colours depend on id stability ([ADR 0006](0006-colour-follows-the-printed-piece.md)).
- Merging drops anything nested inside the two neighbours, which is why removal is limited to single-cell sides.
- The code calls a compartment a `cell` (`Cell`, `cellId`, `cellcolors.ts`); JSON ids keep the `c` prefix. See [GLOSSARY.md](../../GLOSSARY.md).
