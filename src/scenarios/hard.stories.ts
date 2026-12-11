// The Hard cases rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/6 Hard cases" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const BedSmaller: StoryObj = { name: "A bed smaller than the drawer", render: draw("bed-smaller") };
export const Seed57: StoryObj = { name: "seed57: a floor seam along a jog", render: draw("seed57") };
export const Seed40: StoryObj = { name: "seed40: a floor seam across a short jog", render: draw("seed40") };
export const Warnings: StoryObj = { name: "Warnings on the plan", render: draw("warnings") };
