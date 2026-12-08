# Editor session: apply if it generates, snapshot undo, autosave

Status: accepted, records the code at 0.7.2. Rules: [inventory §9](../business-logic-inventory.md#9-editor-session-edits-undo-autosave) (R1–R8), G14.

## Context

Every edit regenerates the whole insert. The editor must stay on a buildable design while the user drags and types, never lose work, and make undo simple.

## Decision

- An edit produces a candidate design that is kept only if it generates, unless forced, in which case its problems are shown (R1, `apply` in `src/app/editor.ts`).
- Drags snap to 0.5 mm or 0.5 % and use rough frames ([ADR 0005](0005-geometry-and-finishes.md)); a click without movement never re-snaps (R2). Typed values that don't generate stay in their field with an error and the valid range (R3). Design-tab typing collects in a draft applied after 150 ms (R4).
- A click selects a full wall, every time; a selected compartment's edge bands drag one edge on its own inside its range, and crossing marks choose which walls move together ([ADR 0016](0016-wall-segments.md), #180, #181). ~~A second click selects the segment under the pointer~~ (#150, superseded by #180).
- Undo is whole-design snapshots, one per finished edit; the same state twice is not a step; opening a design resets history (R5, `src/core/history.ts`).
- Autosave runs 600 ms after a change, one save at a time; opening is not a change, but a new unsaved design saves at once (R6).
- F1 and the ? help button open the guide's layout section with *Back to <design>* (R7); standard undo/redo/delete shortcuts (R8).

## Consequences

- Snapshot undo is simple and exact; designs are small JSON, so memory is not a concern.
- Most of these rules are covered only by the web smoke test, not unit tests.
