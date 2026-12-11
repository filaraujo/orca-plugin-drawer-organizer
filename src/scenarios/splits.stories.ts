// The Splits rung (#236): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/1 Splits" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const EmptyTray: StoryObj = { name: "Empty tray", render: draw("empty-tray") };
export const Split1x2: StoryObj = { name: "1 × 2", render: draw("split-1x2") };
export const Split1x3Mm: StoryObj = { name: "1 × 3 by mm", render: draw("split-1x3-mm") };
export const Split2x2: StoryObj = { name: "2 × 2", render: draw("split-2x2") };
export const Nested: StoryObj = { name: "Nested splits", render: draw("split-nested") };
