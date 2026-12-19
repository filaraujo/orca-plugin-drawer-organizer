import type { MarkKind } from "../../legend.js";
import type { PlanEvents, PlanHandle, PlanInput } from "../../plan.js";
import { useStore, type EditorState, type EditorStore, type Store } from "../../store.js";
import type { PlanView } from "../../view.js";
import { Plan } from "./Plan.js";

/** The Editor state the plan is drawn from. */
export type PlanState = Pick<EditorState, "good" | "design" | "selection" | "tab" | "split" | "hoverAxis" | "inspecting" | "wallPick" | "dragging">;

export interface EditorPlanProps {
  store: EditorStore;
  view: Store<PlanView>;
  /** The plan's input from the Editor state, and nothing else: `undefined` while no design has built. */
  input(s: PlanState): PlanInput | undefined;
  events: PlanEvents;
  handle: PlanHandle;
  onDrawn(): void;
  onMarks(kinds: MarkKind[]): void;
}

/** The Editor's plan: the open design from the Editor store, at the frame the view sets. */
export function EditorPlan({ store, view, input, events, handle, onDrawn, onMarks }: EditorPlanProps) {
  const good = useStore(store, (s) => s.good);
  const design = useStore(store, (s) => s.design);
  const selection = useStore(store, (s) => s.selection);
  const tab = useStore(store, (s) => s.tab);
  const split = useStore(store, (s) => s.split);
  const hoverAxis = useStore(store, (s) => s.hoverAxis);
  const inspecting = useStore(store, (s) => s.inspecting);
  const wallPick = useStore(store, (s) => s.wallPick);
  const dragging = useStore(store, (s) => s.dragging);
  const frame = useStore(view, (v) => v.frame);
  const labelOpacity = useStore(view, (v) => v.labelOpacity);
  const hover = useStore(view, (v) => v.hover);
  const highlight = useStore(view, (v) => v.highlight);
  const shown = input({ good, design, selection, tab, split, hoverAxis, inspecting, wallPick, dragging });
  return (
    <Plan
      input={shown}
      frame={frame}
      labelOpacity={labelOpacity}
      hover={hover}
      highlight={highlight}
      events={events}
      handle={handle}
      onDrawn={onDrawn}
      onMarks={onMarks}
    />
  );
}
