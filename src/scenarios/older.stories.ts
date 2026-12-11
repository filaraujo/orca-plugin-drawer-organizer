// The Older designs rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/5 Older designs" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const OlderSteppedWall: StoryObj = { name: "A stepped wall from a v2 file", render: draw("older-stepped-wall") };
export const OlderNotchedMerge: StoryObj = { name: "A merged L from a v2 file", render: draw("older-notched-merge") };
export const OlderCrossingLinks: StoryObj = { name: "Crossing links dropped on load", render: draw("older-crossing-links") };
