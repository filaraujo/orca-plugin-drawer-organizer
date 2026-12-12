// What an interactive rung's stories share (#249, #251): Actual, a live plan from
// the scenario's first step, beside Expected, its last step, then the check
// list; and a story's `play`, given the scenario's steps.
import type { StoryObj } from "@storybook/html-vite";
import { h } from "../app/dom.js";
import { drawPlan } from "./draw.js";
import { scenario, type Step } from "./index.js";
import { BAR_ROOM, drawLive, liveOf, type LiveOptions } from "./live.js";
import { atStep } from "./play.js";

/** Scenario `id`'s story: Actual, the live plan (with `options`), captioned `hint` (what to tap), and Expected, side by side; then what to check. */
export const drawActual = (id: string, hint: string, options?: LiveOptions) => () => {
  const s = scenario(id);
  const last = s.steps[s.steps.length - 1];
  const live = drawLive(s.steps[0].design, options);
  const expected = drawPlan(last.design, last.select);
  expected.style.marginTop = `${BAR_ROOM}px`;
  const startOver = h("button", { type: "button", class: "sc-reset", onClick: () => liveOf(live.parentElement!).reset() }, "Start over");
  return h(
    "div",
    { class: "sc" },
    h(
      "div",
      { class: "sc-steps" },
      h("figure", { class: "sc-step" }, live, h("figcaption", {}, `Actual: ${hint} `, startOver)),
      h("figure", { class: "sc-step" }, expected, h("figcaption", {}, `Expected: ${last.label}`)),
    ),
    h("div", { class: "sc-check" }, h("p", { class: "h" }, "Check"), h("ul", {}, ...s.check.map((c) => h("li", {}, c)))),
  );
};

/**
 * Reach scenario step `target` as one Storybook step, named after it: `act` (the taps that get there),
 * then the live plan checked against it (`atStep`), then `check`, what else the step must hold. Without
 * `act`, the plan is checked where it is: the start.
 */
/** Storybook's `step`: a named group in the Interactions panel. */
type StepFunction = Parameters<NonNullable<StoryObj["play"]>>[0]["step"];

export type Reach = (target: Step, act?: () => unknown, check?: () => unknown) => Promise<void>;

/** Scenario `id`'s story's play, given its steps, `reach` and, for what no step is, Storybook's `step`. */
export const play =
  (id: string, run: (root: HTMLElement, steps: Step[], reach: Reach, step: StepFunction) => Promise<void>): StoryObj["play"] =>
  ({ canvasElement, step }) =>
    run(
      canvasElement,
      scenario(id).steps,
      async (target, act, check) => {
        await step(target.label, async () => {
          await act?.();
          await atStep(canvasElement, target);
          await check?.();
        });
      },
      step,
    );
