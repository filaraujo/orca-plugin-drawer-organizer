// The Pieces and gaps rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/4 Pieces and gaps" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const FirstPushFree: StoryObj = { name: "The first wall push turns the layout free", render: draw("first-push-free") };
export const Pinwheel: StoryObj = { name: "A pinwheel round a gap", render: draw("pinwheel") };
export const PushOnlyTouched: StoryObj = { name: "Push and pull only the pieces touched", render: draw("push-only-touched") };
export const GapFill: StoryObj = { name: "A gap opens, then Fill", render: draw("gap-fill") };
export const GapGrow: StoryObj = { name: "Grow over a gap", render: draw("gap-grow") };
export const GapUnder5mm: StoryObj = { name: "A gap under 5 mm closes", render: draw("gap-under-5mm") };
