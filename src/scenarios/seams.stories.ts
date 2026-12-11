// The Seams rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/3 Seams" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const SeamModes: StoryObj = { name: "Auto, Split and Joined on one divider", render: draw("seam-modes") };
export const SeamJoinedTooBig: StoryObj = { name: "Joined on a tray too wide for the bed", render: draw("seam-joined-too-big") };
export const SeamNestedEnable: StoryObj = { name: "Split on a nested divider turns its parent on too", render: draw("seam-nested-enable") };
export const SeparateOnlyThatPiece: StoryObj = { name: "Separate splits only that piece", render: draw("separate-only-that-piece") };
export const SeparateThenJoin: StoryObj = { name: "Separate, then Join", render: draw("separate-then-join") };
