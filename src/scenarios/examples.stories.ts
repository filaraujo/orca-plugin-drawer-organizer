// The Examples rung (#237): one story per scenario, static, plan only. Storybook
// reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario } from "./index.js";

export default { title: "Plan/7 Examples" } satisfies Meta;

const draw = (id: string) => () => drawScenario(scenario(id));

export const ExampleCutleryTray: StoryObj = { name: "Cutlery tray", render: draw("example-cutlery-tray") };
export const ExampleJunkDrawer: StoryObj = { name: "Junk drawer", render: draw("example-junk-drawer") };
export const ExampleSpiceRows: StoryObj = { name: "Spice rows", render: draw("example-spice-rows") };
export const ExampleBitsAndDrivers: StoryObj = { name: "Bits and drivers", render: draw("example-bits-and-drivers") };
export const ExampleDeskStationery: StoryObj = { name: "Desk stationery", render: draw("example-desk-stationery") };
