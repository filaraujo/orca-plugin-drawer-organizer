// What an interactive rung's stories share (#249, #251): Actual, a live plan from
// the scenario's first step, beside Expected, its last step, then the check
// list; and a story's `play`, given the scenario's steps.
import type { StoryObj } from "@storybook/html-vite";
import { h } from "../app/dom.js";
import { drawPlan } from "./draw.js";
import { scenario, type Step } from "./index.js";
import { BAR_ROOM, drawLive, liveOf } from "./live.js";

/** Scenario `id`'s story: Actual, the live plan, captioned `hint` (what to tap), and Expected, side by side; then what to check. */
export const drawActual = (id: string, hint: string) => () => {
  const s = scenario(id);
  const last = s.steps[s.steps.length - 1];
  const live = drawLive(s.steps[0].design);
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

/** Scenario `id`'s story's play, given its steps. */
export const play =
  (id: string, run: (root: HTMLElement, steps: Step[]) => Promise<void>): StoryObj["play"] =>
  ({ canvasElement }) =>
    run(canvasElement, scenario(id).steps);
