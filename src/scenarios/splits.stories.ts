// The Splits rung (#236, #249): one story per scenario, two plans. Actual is a
// live plan: it starts from the scenario's first step and reacts to taps as the
// editor does (select, the action bar, wall drags). The story's `play`, which
// Storybook runs as it opens and `npm run test:stories` runs headless, taps its
// way through the steps, checking each, so Actual ends where Expected (the last
// step) is; Start over takes it back to step 1 to try by hand. Storybook reads
// each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { dragWall, liveScale, press, sized, sizeOf, splitSelected, tapCell } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/1 Splits", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a compartment, then split it");

export const EmptyTray: StoryObj = {
  name: "Empty tray",
  render: draw("empty-tray"),
  play: play("empty-tray", async (root, [start, selected], reach) => {
    await reach(start);
    await reach(selected, () => tapCell(root, "c1"));
  }),
};

export const Split1x2: StoryObj = {
  name: "1 × 2",
  render: draw("split-1x2"),
  play: play("split-1x2", async (root, [start, selected, cols], reach, step) => {
    await reach(start);
    const depth = sizeOf(root, "c1", "y");
    await reach(selected, () => tapCell(root, "c1"));
    await reach(
      cols,
      () => press(root, "Split into columns"),
      async () => {
        await sized(root, "x", ["c1", "c2"]);
        await sized(root, "y", ["c1", "c2"], depth);
      },
    );
    // The divider drags as in the editor: 20 mm right, snapped to 0.5 %.
    const width = sizeOf(root, "c1", "x");
    await step("Drag the divider 20 mm right", async () => {
      await dragWall(root, "d1", 20 * liveScale(root));
      await expect(sizeOf(root, "c1", "x")).toBeGreaterThan(width + 15);
      await expect(sizeOf(root, "c1", "x") + sizeOf(root, "c2", "x")).toBeCloseTo(2 * width, 3);
    });
    // And back: the 0.5 % snap brings it home, so Actual ends as Expected.
    await reach({ ...cols, label: "Drag it back" }, () => dragWall(root, "d1", -20 * liveScale(root)));
  }),
};

// The plan has no By size split: the inspector's Split runs at 60 mm, then at 80 on what's left.
export const Split1x3Mm: StoryObj = {
  name: "1 × 3 by mm",
  render: draw("split-1x3-mm"),
  play: play("split-1x3-mm", async (root, [start, selected, first, rest, second], reach) => {
    await reach(start);
    await reach(selected, () => tapCell(root, "c1"));
    await reach(
      first,
      () => splitSelected(root, "x", { mode: "mm", mm: 60 }),
      () => sized(root, "x", ["c1"], 60),
    );
    await reach(rest, () => tapCell(root, "c2"));
    await reach(
      second,
      () => splitSelected(root, "x", { mode: "mm", mm: 80 }),
      async () => {
        await sized(root, "x", ["c1"], 60);
        await sized(root, "x", ["c2"], 80);
      },
    );
  }),
};

export const Split2x2: StoryObj = {
  name: "2 × 2",
  render: draw("split-2x2"),
  play: play("split-2x2", async (root, [start, selected, rows, front, frontCols, back, quarters], reach) => {
    await reach(start);
    await reach(selected, () => tapCell(root, "c1"));
    await reach(rows, () => press(root, "Split into rows"));
    await reach(front, () => tapCell(root, "c1"));
    await reach(frontCols, () => press(root, "Split into columns"), () => sized(root, "x", ["c1", "c3"]));
    await reach(back, () => tapCell(root, "c2"));
    await reach(
      quarters,
      () => press(root, "Split into columns"),
      async () => {
        await sized(root, "x", ["c1", "c2", "c3", "c4"]);
        await sized(root, "y", ["c1", "c2", "c3", "c4"]);
      },
    );
  }),
};

export const Nested: StoryObj = {
  name: "Nested splits",
  render: draw("split-nested"),
  play: play("split-nested", async (root, [cols, left, leftRows, backLeft, leftThree, frontLeft, split], reach) => {
    await reach(cols);
    const right = [sizeOf(root, "c2", "x"), sizeOf(root, "c2", "y")];
    await reach(left, () => tapCell(root, "c1"));
    await reach(leftRows, () => press(root, "Split into rows"), () => sized(root, "y", ["c1", "c3"]));
    await reach(backLeft, () => tapCell(root, "c3"));
    await reach(leftThree, () => press(root, "Split into rows"), () => sized(root, "y", ["c3", "c4"]));
    await reach(frontLeft, () => tapCell(root, "c1"));
    await reach(
      split,
      () => press(root, "Split into columns"),
      async () => {
        await sized(root, "x", ["c1", "c5"]);
        // The right column untouched.
        await sized(root, "x", ["c2"], right[0]);
        await sized(root, "y", ["c2"], right[1]);
      },
    );
  }),
};
