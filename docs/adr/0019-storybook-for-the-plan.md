# Storybook for checking the plan by eye, dev only

Status: accepted, records the code at 0.26.5. Issues: #170, #236.

## Context

Regressions in the plan model (merges, separates, seams, piece walls, gaps) show up as a wrong-looking plan, often in a case nobody opened since the last change. Tests count pieces and tiles but don't see a plan. A `/scenarios` route inside the app was planned first; the owner chose a dev-only tool instead, so nothing ships for it. Storybook is the repo's first UI dev tool.

## Decision

- **Storybook, dev only.** `storybook` and `@storybook/html-vite` (the app is plain TS, no framework) are devDependencies, configured in `.storybook/`. `npm run storybook` runs it locally. It is never part of `build:web`, `build` or the deploy: `src/web/main.ts` doesn't import it, so `dist/web` is the same with or without it.
- **Plan only** (superseded by 0029: every view now has stories; this still describes the plan's). A story mounts the editor's own plan (`createPlan`, `src/app/plan.ts`) read-only, at Top, assembled; no editor, inspector, strip or 3D view. The page takes the app's styles from `src/app/index.html`.
- **One plan input.** `planInput(design, result, selection, extras)` (`src/app/planinput.ts`) is the pure part of what the editor passes the plan. The editor and the stories both call it; the editor's own marks (split preview, Size rows, joined walls, piece wall grips, seam taps) come in `extras`, off by default. So a story draws what the editor draws for the same design.
- **Real tile plan.** Stories run `generate()` on manifold's WASM, loaded once in `.storybook/preview.ts`, as the editor does, not a geometry-free shortcut.
- **Scenarios in code.** `test/scenarios/` holds the registry: each `Scenario` is a list of labelled steps built from `newDesign` with the core ops the editor calls (`scenario.ts`), and a check list. A story draws the steps side by side with the checks. Stories are static: no `play` functions (the Splits and Merges rungs are interactive since 0020).
- **One check list** (`test/scenarios/check.ts`, #238, #249). What a scenario step must be is one list of checks, each naming what it looks at and giving what the step has and should have, compared deeply; the vitest pass over every step (`test/scenario-steps.ts`, shared by `test/scenarios*.test.ts`) and the stories' play functions run the same ones. Dev only: tile closure comes from the tests' STL oracle (`test/tile-check.ts`).
- **Checked by eye.** No screenshot baselines, no Chromatic: nothing uploads the stories. CI runs `storybook build`, not deployed, so a story that stops compiling fails the PR.

## Consequences

- The plan's input has one builder; a new field the editor passes the plan goes in `planInput` when it comes from the design, in `extras` when it is the editor's.
- Each story's name is written out in its `*.stories.ts`: Storybook reads names from the source.
- Storybook adds devDependencies and a CI step, nothing at runtime.
