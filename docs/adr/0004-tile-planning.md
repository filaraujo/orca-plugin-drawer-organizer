# Tile planning: guillotine cuts, forced floor seams, ranking

Status: accepted, records the code at 0.7.2. Rules: [inventory §4](../business-logic-inventory.md#4-tiles-and-print-bed-seams) (T1–T17), [X2, X4](../business-logic-inventory.md#cross-cutting-inconsistencies).

## Context

A drawer is often larger than the printer **bed**, so the **insert** must be cut into **tiles** that each fit the **usable bed** (bed − 2 · margin, flat or turned 90°, T1). Cuts are best along dividers, where a **tile seam** is just two walls back to back, and the user must be able to force or forbid a cut per divider ([ADR 0003](0003-dividers-height-notch-seam-mode.md)).

## Decision

- Tiles come from **guillotine cuts** across the whole piece being cut (T2, `src/core/tiles.ts`). A divider can carry a seam only if it spans the piece's whole inside (T3).
- A compartment larger than the usable bed gets a forced **floor seam**, tried on the fewest equal parts and on bed-length grids from either insert edge (T4); a forced seam that would land on a parallel divider moves clear of it (T5). Floor seams add no walls (T17).
- **Forced seam lines** (`src/core/tiles.ts`): they come from grids of arbitrary length, so they are rounded to 1e-6 mm (`clean`); a divider seam stays exactly on its divider, or its tile edges would miss the walls built there. A forced seam may not leave a tile narrower than 10 mm (`MIN_STRIP`) beside a piece edge, the outline or another seam (a forced one just across a jog, say), also where it was moved off a wall. The check uses the tiles' printed size: each loses half a tile gap at every seam.
- Candidate plans are ranked, in order: fewest uncut Split dividers, least oversized area, fewest forced seams, fewest tiles, shortest forced seams, largest smallest tile (T6). Split dividers are always cut when the layout allows; Joined never (T7). The planner is deterministic (T15).
- **Uncut Split dividers**: a divider split by a cross seam can be uncut in two pieces; it counts once when ranking plans. A Split divider cut in some pieces is shown as a seam; only one cut nowhere is reported as unmet (`unmet`, the `seamNotPossible` warning).
- Each tile loses half the **tile gap** on every seam edge (T8). A seam along a divider doubles it into two full walls along the cut span (T10); compartments beside it report their inner size shrunk by (wall + gap)/2 (T11).
- A seam may follow a stepped divider only where each moved segment stands at least wall + tile gap off its line; forced seams keep clear of moved segments ([ADR 0016](0016-wall-segments.md), #149).
- Tile ids are `r<row>c<col>`: rows from the front, columns left to right (T9). The app shows and exports them as `<piece letter>.<n>` (A.1, A.2…, #122). Tiles starting within wall + tile gap of each other along y share a row. A turned tile is rotated to lie on the bed as printed (T14).
- **Warnings** (`oversizeCompartment`, `seamNotPossible`, `tileTooLarge`, T12) never block export: every tile still gets an STL (T13).
- **One `oversizeCompartment` warning per compartment and axis** (`planReport` in `src/core/index.ts`), listing its forced lines; a line split into segments by other seams counts once. A forced line through several oversized compartments' floors (one seam across a row of them) warns each of them, not only the one it was planned for (#117); a compartment it crosses that is no larger than the usable bed (with its walls) isn't warned.

## Consequences

- Fewer tiles beats shorter forced seams, so a forced seam may run on through compartments that fit (T6).
- Home's tile estimate is a plain bed grid that ignores dividers and walls, so it can differ from the real plan (T16).
- Tile names follow from printed-piece letters, so a card and its tiles read alike ([ADR 0007](0007-bottom-strip.md), X2, fixed in #122).
- "Usable bed" is recomputed in four places (X4).
