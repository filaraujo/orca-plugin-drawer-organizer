# Derivations remembered per design and layout

Status: accepted, records the code at 0.37.0. Issues: #272.

## Context

One edit lays out, joins and settles the same free root many times over; a merge plans the same layouts again and again, and every seam's merge plans the design's own; `keepSeams` and `separateAt` check many candidate edits of one layout; a drag builds a new design every frame. Worked out afresh each time, these were too slow (#272).

## Decision

- **Never changed once shown.** A design object is never changed once shown, so what it derives is remembered per object in a `WeakMap`: its layout (`laidOf` in `src/app/plansession.ts`).
- **Per layout** (#272). Tile-plan seams per layout and the rest of the design's settings (`tilePlanMemo` in `src/app/seamjoin.ts`). A free root's named gaps and walls per root (`freeParts` in `src/core/layout.ts`): each gap takes the id of the stored gap it overlaps most (`g<n>` past the highest otherwise), each wall the id and settings of the stored entry naming its pair (`d<n>` past the highest divider id otherwise). The rule breaks of the layout before an edit (`brokenIn` in `src/core/planner.ts`), since `keepSeams` and `separateAt` check many edits of one.
- **No pair search** (`freeParts`). Contacts between pieces and gaps are found by sweeping low faces sorted along each axis: only a thing whose low face is on another's high face, beside it along that face, can touch it. The thing each compartment or gap belongs to is looked up in a map built once. Trying every pair, and a linear lookup per wall entry per contact, were too slow (#272).
- **Size rows** (`src/app/sizerows.ts`, `src/app/editor.ts`). What the rows probe on a layout takes about 36 passes each, so the editor remembers it per design. Probing shown sizes after a layout change builds without finishes (scoop 0, top edge none): they don't move seams.
- **Nothing for a drag frame** (`createPlanSession` in `src/app/plansession.ts`). Mid-drag the action bar is hidden before its actions are worked out: every frame is a new design, and its actions (a tile plan) would be worked out and never shown. A drag taps no seams, so the seam taps last worked out stand until it ends.

## Consequences

- A design or layout must not be changed in place once shown: a memo would go on returning what it derived before.
- Edits on a large seam grid are held to a time budget ([ADR 0024](0024-ci-tests-and-deploy.md)).
