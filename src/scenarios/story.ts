import type { StoryObj } from "@storybook/html-vite";
import { h } from "../app/dom.js";
import { drawPlan } from "./draw.js";
import { scenario, type Step } from "./index.js";
import { BAR_ROOM, drawLive, liveOf, type LiveOptions } from "./live.js";
import { atStep } from "./play.js";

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

type StepFunction = Parameters<NonNullable<StoryObj["play"]>>[0]["step"];

export type Reach = (target: Step, act?: () => unknown, check?: () => unknown) => Promise<void>;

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
