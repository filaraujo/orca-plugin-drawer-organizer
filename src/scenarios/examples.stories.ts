// The Examples rung (#237): one story per scenario, two plans, as the other
// interactive rungs' (story.ts). Actual is a live plan: it starts from the
// example's empty drawer and reacts as the editor does. The story's `play`, which
// Storybook runs as it opens and `npm run test:stories` runs headless, builds the
// example a move at a time (examples.ts), checking each, then opens the example's
// file as Home does: the same layout as built, so Actual ends where Expected (the
// example) is. Start over takes it back to the empty drawer to try by hand.
// Storybook reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { barLabel, movesOf, type Move } from "./examples.js";
import { liveOf } from "./live.js";
import { notchSelected, openFile, press, sized, sizeOf, splitSelected, tapCell, tapSeam, tapWall } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/7 Examples", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "built from the empty drawer, then the example opened; tap and edit as in the editor");

/** Make `move` on the live plan, as a person would. */
function make(root: HTMLElement, move: Move): Promise<void> {
  if ("cell" in move) return tapCell(root, move.cell);
  if ("wall" in move) return tapWall(root, move.wall);
  if ("seam" in move) return tapSeam(root, move.seam);
  if ("bar" in move) return press(root, barLabel(move.bar));
  if ("split" in move) return splitSelected(root, move.split, move.spec);
  return notchSelected(root);
}

/**
 * Scenario `id`'s play: from the empty drawer, each of its moves a step, then the example's file
 * opened, which changes nothing: the layout is the one built. Then `check`, what else the example holds.
 */
const builds = (id: string, check?: (root: HTMLElement) => unknown) =>
  play(id, async (root, [empty, ...steps], reach) => {
    const opened = steps.pop()!;
    await reach(empty);
    for (const [i, move] of movesOf(id).entries()) await reach(steps[i], () => make(root, move));
    const built = liveOf(root).design.layout;
    await reach(
      opened,
      () => openFile(root, opened.file!),
      async () => {
        await expect(liveOf(root).design.layout, "the layout built").toEqual(built);
        await check?.(root);
      },
    );
  });

export const ExampleCutleryTray: StoryObj = {
  name: "Cutlery tray",
  render: draw("example-cutlery-tray"),
  play: builds("example-cutlery-tray", (root) => sized(root, "x", ["c1", "c7"])),
};

export const ExampleJunkDrawer: StoryObj = {
  name: "Junk drawer",
  render: draw("example-junk-drawer"),
  // Front left split in columns at 100 mm.
  play: builds("example-junk-drawer", (root) => expect(sizeOf(root, "c1", "x")).toBeLessThan(sizeOf(root, "c5", "x"))),
};

export const ExampleSpiceRows: StoryObj = {
  name: "Spice rows",
  render: draw("example-spice-rows"),
  play: builds("example-spice-rows", (root) => sized(root, "x", ["c1", "c3", "c4", "c5", "c2", "c6", "c7", "c8"])),
};

export const ExampleBitsAndDrivers: StoryObj = {
  name: "Bits and drivers",
  render: draw("example-bits-and-drivers"),
  play: builds("example-bits-and-drivers", async (root) => {
    await sized(root, "x", ["c4", "c6"]);
    await sized(root, "x", ["c2", "c5"]);
  }),
};

export const ExampleDeskStationery: StoryObj = {
  name: "Desk stationery",
  render: draw("example-desk-stationery"),
  // The front row parted at 120 mm, the back at 200: 80 mm out of line.
  play: builds("example-desk-stationery", (root) => expect(sizeOf(root, "c2", "x") - sizeOf(root, "c1", "x")).toBeCloseTo(80, 3)),
};
