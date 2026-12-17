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
- **Strip popover** (`src/app/editor.ts`). A click outside the strip items and the popover closes it; the selection stays. It listens on `click`, not `pointerdown`: re-rendering the plan mid-press would swallow the press's own click.
- **Inspector rebuilds wait for a press** (`renderInspector` in `src/app/editor.ts`). A text box commits on blur, so pressing a button right after typing would rebuild the panel under the press and lose the click. While a press on an inspector button is down, a rebuild waits until it is released and its click has run. Only presses on controls count: a press on the inspector's scrollbar may never get its `pointerup`. A rebuild clears the hovered segment, since a removed button never gets its `pointerleave`.
- **Design-tab picks** (`src/app/editor.ts`). A pick shows at once and generates after the next paint (`requestAnimationFrame`), with a 100 ms timer as fallback: a hidden page gets no frames.
- **Seam focus** (`src/app/planlayers.ts`, #222). The selected seam's pill anchor is focusable (`tabindex="-1"`), so a seam picked from the keyboard keeps the focus.
- **Typed compartment sizes** (#134, `src/app/resize.ts`). The Selection panel's Size row moves a divider only between its neighbours (L7), keeping every part it resizes at least 5 mm (`MIN_PART_MM`, L8) as shown, i.e. including its current shrink beside a seam. Sizes are the shown ones, shrunk beside a seam (T11); the shrink is added back on commit, so the typed number is what the plan shows after the rebuild. The row works on a layout with the splits of the axis beside the compartment's walls lifted into one (`liftBeside`), so a wall moves only the two compartments beside it. `resizeSettled` builds iteratively, since auto seams move with the divider and change the shrink beside them: each build corrects the divider by what the shown size missed, at most 4 builds (`SETTLE_STEPS`), stopping within 0.01 mm (`SETTLE_MM`, below the 0.1 mm shown). A settled size more than 0.05 mm off (`HOLD_MM`, half the 0.1 mm shown) is refused, as when the seams keep flipping (#141). Every part the wall resizes, and every other part a re-planned seam shrinks, must stay at least 5 mm as shown in that build (#142, L8).

## Consequences

- Snapshot undo is simple and exact; designs are small JSON, so memory is not a concern.
- Most of these rules are covered only by the web smoke test, not unit tests.
