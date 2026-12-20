import type { StoryObj } from "@storybook/react-vite";
import { StepPlan } from "./draw.js";
import { scenario, type Step } from "../../test/scenarios/index.js";
import { BAR_ROOM, LivePlan, liveOf, type LiveOptions } from "./live.js";
import { atStep } from "./play.js";

/** A scenario to try: its first step live, beside the last step as it should come out, and what to check. */
function Actual({ id, hint, options }: { id: string; hint: string; options?: LiveOptions }) {
  const s = scenario(id);
  const last = s.steps[s.steps.length - 1];
  return (
    <div className="sc">
      <div className="sc-steps">
        <figure className="sc-step">
          <LivePlan start={s.steps[0].design} options={options} />
          <figcaption>
            {`Actual: ${hint} `}
            <button type="button" className="sc-reset" onClick={(e) => liveOf(e.currentTarget.closest("figure")!).reset()}>
              Start over
            </button>
          </figcaption>
        </figure>
        <figure className="sc-step">
          <StepPlan design={last.design} selection={last.select} top={BAR_ROOM} />
          <figcaption>{`Expected: ${last.label}`}</figcaption>
        </figure>
      </div>
      <div className="sc-check">
        <p className="text-12 font-semibold tracking-[.04em] text-muted uppercase">Check</p>
        <ul>
          {s.check.map((c, i) => (
            <li key={i}>{c}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export const drawActual = (id: string, hint: string, options?: LiveOptions) => () => <Actual id={id} hint={hint} options={options} />;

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
