// The Examples rung (#237): one story per scenario, two plans, as the other
// interactive rungs' (story.ts). Actual is a live plan: it starts from the
// example's empty drawer and reacts as the editor does. The story's `play`, which
// Storybook runs as it opens and `npm run test:stories` runs headless, opens the
// example's file as Home does and checks it, then taps it to show it edits, so
// Actual ends where Expected (the example) is; Start over takes it back to the
// empty drawer to try by hand. Storybook reads each story's name from the source,
// so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { atStep, openFile, sized, sizeOf, tapCell, tapSeam } from "./play.js";
import type { Step } from "./scenario.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/7 Examples", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "the empty drawer, then the example opened; tap and edit as in the editor");

/** From the empty drawer, open the example's file as Home does: the plan is the example. */
async function opens(root: HTMLElement, [empty, example]: Step[]) {
  await atStep(root, empty);
  await openFile(root, example.file!);
  await atStep(root, example);
}

export const ExampleCutleryTray: StoryObj = {
  name: "Cutlery tray",
  render: draw("example-cutlery-tray"),
  play: play("example-cutlery-tray", async (root, steps) => {
    await opens(root, steps);
    await sized(root, "x", ["c1", "c7"]);
    // The seam between the two front pieces selects.
    await tapCell(root, "c1");
    await tapSeam(root, "d6");
  }),
};

export const ExampleJunkDrawer: StoryObj = {
  name: "Junk drawer",
  render: draw("example-junk-drawer"),
  play: play("example-junk-drawer", async (root, steps) => {
    await opens(root, steps);
    // Front left split in columns at 100 mm.
    await expect(sizeOf(root, "c1", "x")).toBeLessThan(sizeOf(root, "c5", "x"));
    await tapCell(root, "c5");
  }),
};

export const ExampleSpiceRows: StoryObj = {
  name: "Spice rows",
  render: draw("example-spice-rows"),
  play: play("example-spice-rows", async (root, steps) => {
    await opens(root, steps);
    await sized(root, "x", ["c1", "c3", "c4", "c5", "c2", "c6", "c7", "c8"]);
    await tapCell(root, "c4");
  }),
};

export const ExampleBitsAndDrivers: StoryObj = {
  name: "Bits and drivers",
  render: draw("example-bits-and-drivers"),
  play: play("example-bits-and-drivers", async (root, steps) => {
    await opens(root, steps);
    await sized(root, "x", ["c4", "c6"]);
    await sized(root, "x", ["c2", "c5"]);
    await tapCell(root, "c7");
  }),
};

export const ExampleDeskStationery: StoryObj = {
  name: "Desk stationery",
  render: draw("example-desk-stationery"),
  play: play("example-desk-stationery", async (root, steps) => {
    await opens(root, steps);
    // The front row parted at 120 mm, the back at 200: 80 mm out of line.
    await expect(sizeOf(root, "c2", "x") - sizeOf(root, "c1", "x")).toBeCloseTo(80, 3);
    await tapCell(root, "c3");
    await tapSeam(root, "d2");
  }),
};
