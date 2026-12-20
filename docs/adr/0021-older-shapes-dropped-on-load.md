# Older shapes dropped on load: old files open simplified

Status: accepted, records the code at 0.29.0. Issues: #278 (supersedes #266 and #264's split). Supersedes [ADR 0016](0016-wall-segments.md); the crossing links, cuts and part settings of [ADR 0002](0002-compartment-layout-tree.md); the gaps on a tree of [ADR 0017](0017-pieces-seams-and-gaps.md); and what ADRs 0001, 0004, 0006 and 0008 say about stepped walls and notched or merged compartments. Amends [ADR 0011](0011-persistence-and-schema-evolution.md).

## Context

The editor no longer makes stepped walls (#202 removed the last control), L-shaped or notched compartments, merged cells (`into`), crossing links, cuts or part settings (#178, #181, #188, #214), or gaps on a tree of splits (#214 made gaps free pieces). Files still carry them: v2 files, and v3 files saved before #264. Keeping them meant laying out, drawing, generating and converting shapes nothing else makes: #264 split L-shaped compartments on load, and #266 asked to straighten stepped walls with every wall kept where it was. That conversion was built and worked for every checked-in repro but one, at the cost of a geometry search on load and of keeping all the legacy layout code alive for it. The owner decided to drop support for these shapes instead: old files need not open as saved.

## Decision

- **On load, any schema version** (`openDesign`, `sanitizeLayout` in `src/core/persist.ts`): the raw JSON is reduced to what the current editor makes. Every divider loses `segments`, `cuts`, `parts`, `links` and `lock`; every cell loses `into`; a tree of splits holding gaps (`empty` cells) becomes a free root (`toFree`, ADR 0018), or where that fails loses its `empty` flags. Free roots' pieces are cleaned the same way. Nothing searches geometry, and loading still never validates it.
- **Gaps on load** (`openDesign`, `sanitizeLayout`). A free root's pieces are trees of their own: a gap there is the free root's, never a tree's, so `empty` inside a free piece doesn't count as a tree gap. A design without the sizes to lay it out (drawer, clearance, wall) keeps its tree gaps as compartments: `toFree` needs the region and the wall thickness.
- **The app says so**: `OpenedDesign.simplified` is true when anything was dropped, and opening such a file toasts that it was saved by an older version and its stepped walls, merges and crossing cuts were removed.
- **The model has none of it**: the layout types, `computeLayout`, the tile planner, `generate`, the plan, the 3D view, thumbnails and the cards know only straight dividers, rectangular compartments and crossings where one wall runs through (`flipCrossing` stays). A wall segment (`src/core/segments.ts`) is just the stretch of a divider between two walls that meet it.
- **Older designs rung** (`test/scenarios/older.ts`, `older.stories.ts`; #237, #278). The ladder's fifth rung holds what v2 files carry that the editor no longer makes (stepped walls, compartments merged into an L, crossing links), written out as stored, since this version's types have none of those fields. Each story's `play` opens the scenario's v2 file as the editor does and checks it simplified: every wall straight, every compartment a rectangle of its own, no merge, no link.
- **Breaking**: a design with stepped walls opens with each divider straight at its own position, a merged compartment as its cells, a cut crossing with the divider running through, and lost part settings.

## Consequences

- About 8,500 lines of layout, drawing, generation and conversion code and their tests are gone (#278), including `rectangles.ts` (#264) and the straightening rebuild (#266).
- Old designs that used these shapes change on open and must be checked by the person; designs made since #214 open unchanged.
- The schema stays at v3: a v2 or v3 file holding the old fields still parses, it just loses them.
