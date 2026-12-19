import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Plan } from "../app/components/Plan/Plan.js";
import { planHandle, type PlanEvents, type PlanFrame, type PlanInput } from "../app/plan.js";

/** The plan drawn into `host` as the app draws it, for a scenario: each `render` or `setFrame` draws it, then calls `onDrawn`, before returning. */
export function mountPlan(host: HTMLElement, events: PlanEvents, onDrawn?: () => void) {
  const root = createRoot(host);
  const handle = planHandle();
  let input: PlanInput | undefined;
  let frame: PlanFrame | undefined;
  const draw = () => {
    flushSync(() => root.render(<Plan input={input} frame={frame} events={events} handle={handle} />));
    if (input && frame) onDrawn?.();
  };
  return {
    handle,
    setFrame(next: PlanFrame) {
      frame = next;
      draw();
    },
    render(next: PlanInput) {
      input = next;
      draw();
    },
  };
}
