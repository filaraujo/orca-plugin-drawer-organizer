# Interactive Splits stories, with play tests

Status: accepted, records the code at 0.26.8. Issues: #170, #249. Amends 0019 for the Splits rung.

## Context

0019 made every plan story static: one read-only plan per step. A static story shows what a core op builds, not what a tap on the plan does: a regression in the editor's own handlers (the action bar's Split, a wall drag) shows up in no story and no test. The Splits rung is the simplest place to start.

## Decision

- **Actual and Expected.** Each Splits story shows two plans, at one scale, and the check list. Actual is a live plan (`src/scenarios/live.ts`): the editor's `createPlan`, at Top and editable, with the action bar, starting from the scenario's first step. Expected is the scenario's last step, read-only. No inspector, strip, 3D view, undo or save; no plan per step.
- **Actual ends where the play leaves it.** Storybook runs a story's `play` as it opens, so Actual shows the play's end state next to Expected, still interactive. Start over takes it back to step 1 to try by hand.
- **The editor's own handlers.** What a selection can do (`planActions`, `splitBy`) moved out of the editor closure into `src/app/planactions.ts`, a wall drag (`wallDragStart`, `draggedLayout`) into `src/app/walldrag.ts`, and the bar's placement (`showPill`) into `src/app/actionbar.ts`, as `planInput` was (#236). The editor and the live plan call the same functions; the editor's behaviour is unchanged.
- **Play tests.** Each Splits story has a `play` function that taps the plan (a compartment, then the bar's Split into columns / rows) and checks each step: the compartments' boxes match the step's, its `expect` holds (pieces, tile names, colours), and the sizes its check list names (equal parts, 60 and 80 mm). Where the plan has no control for a step (a split by mm, three equal parts), the play selects by tap and runs the inspector's Split through `splitBy`, as its button does.
- **Headless, in Vitest.** `@storybook/addon-vitest` runs the stories tagged `play` in Chromium through Playwright: `npm run test:stories` (its own config, `vitest.stories.config.ts`; `npm test` needs no browser), and a CI step. No screenshots, even on failure; still no baselines or Chromatic.
- **Synthetic pointers** (`capture` in `src/app/dom.ts`). A play's pointers can't be captured, but their moves still arrive: pointer capture is tried and its failure ignored.
- **Full frames** (`src/scenarios/live.ts`). The live plan runs the editor's drag loop, seam taps and actions, but builds each drag frame in full: it has no 3D view to spare the work for.
- **Size rows written once** (`src/app/sizerows.ts`). The Size section's rows (#134) and its wall picker's states, as the editor's Selection panel works them out for the selected compartment, live in one module, so the size stories' play tests (`src/scenarios/size.stories.ts`) run the editor's code.

## Consequences

- An action the bar offers is written once, in `planactions.ts`; the editor wires it to its edit, undo and panels.
- The other rungs stay static until a story needs a tap.
- The Merges rung followed (#251), the same way, the two sharing the story's layout and `play` (`src/scenarios/story.ts`): its plays tap a wall or a seam's line (#224), then the bar's Merge. The live plan works out the seams a tap selects as the editor does (`tappableSeams`), inline, so `build:web` stays as it was. A merge that would leave an L is refused by the bar since #202: its scenario expects the button disabled, a click on it changing nothing, and the layout as it was.
- The Pieces and gaps rung followed (#260): its plays select a compartment and drag its printed piece's wall grip (#214), or tap a gap, then the bar's Fill or Grow. The live plan draws the selected piece's grips and starts their drag as the editor does (`printedPieceWall`, `draggedLayout`), inline, so `build:web` stays as it was.
- The Hard cases rung followed: each scenario starts where a person would (an empty drawer, a design to edit), its play taps the bar's Split or sets a seam mode. Its stepped-wall repros (seed57, seed40) opened a v3 file to keep a shape the editor can't make, so they went: the generator's unit tests still open them. Its oversize compartment and seam-not-possible scenarios went too, each a copy of a generator test (`test/seams.test.ts`), the second reachable only through the inspector's old seam modes: what stays is a bed smaller than the drawer.
- The Examples rung followed, the last: each example is built from its empty drawer a move at a time (a tap, the bar's or the inspector's Split, the inspector's finger notch), each a step, written once as data (`examples.ts`) that the scenario and the play both read; its last step opens the example's file as Home does, which must leave the layout as built. Every rung is now interactive.
- CI installs Chromium for one step.
- One plan session since #273: what the live plan kept as a copy of the editor's (the seam taps, the piece walls, the actions and the drag loop) is in `src/app/plansession.ts`, which both call, with a per-design cache of what a design derives (its layout, printed pieces, colours, planner pieces, seam taps). The plays run the editor's own plan code; `build:web` grows by about 1 KiB.
