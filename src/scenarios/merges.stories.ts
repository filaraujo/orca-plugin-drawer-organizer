// The Merges rung (#237, #251): one story per scenario, two plans, as the Splits
// rung's (splits.stories.ts). Actual is a live plan: it starts from the scenario's
// first step and reacts to taps as the editor does (a wall, a seam, the action
// bar's Merge). The story's `play`, which Storybook runs as it opens and
// `npm run test:stories` runs headless, taps its way through the steps, checking
// each, so Actual ends where Expected (the last step) is; Start over takes it
// back to step 1 to try by hand. Storybook reads each story's name from the
// source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { liveOf } from "./live.js";
import { press, refused, sized, sizeOf, tapCell, tapSeam, tapWall } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/2 Merges", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a wall or a seam, then Merge");

/** The bar's Merge on the seam selected: nothing stays selected (#222). */
async function mergeSeam(root: HTMLElement) {
  await press(root, "Merge");
  await expect(liveOf(root).selection).toBeNull();
}

export const MergeInPiece: StoryObj = {
  name: "Merge two compartments in a piece",
  render: draw("merge-in-piece"),
  play: play("merge-in-piece", async (root, [start, selected, merged], reach) => {
    await reach(start);
    const width = sizeOf(root, "c3", "x");
    await reach(selected, () => tapWall(root, "d1"));
    await reach(
      merged,
      async () => {
        await press(root, "Merge");
        // The merged compartment stays selected, as in the editor.
        await expect(liveOf(root).selection).toEqual({ kind: "cell", id: "c1" });
      },
      async () => {
        // The right one as it was (#241).
        await sized(root, "x", ["c3"], width);
        await expect(sizeOf(root, "c1", "x")).toBeGreaterThan(2 * width);
      },
    );
  }),
};

export const MergeMergedColumns: StoryObj = {
  name: "Merge on the wall between two merged pieces' columns",
  render: draw("merge-merged-columns"),
  play: play("merge-merged-columns", async (root, [start, selected, merged], reach) => {
    await reach(start);
    const [c1, c4] = [sizeOf(root, "c1", "x"), sizeOf(root, "c4", "x")];
    await reach(selected, () => tapWall(root, "d1"));
    await reach(
      merged,
      async () => {
        await press(root, "Merge");
        await expect(liveOf(root).selection).toEqual({ kind: "cell", id: "c3" });
      },
      async () => {
        await sized(root, "x", ["c1"], c1);
        await sized(root, "x", ["c4"], c4);
      },
    );
  }),
};

// Since #202 the bar's Merge never leaves an L: on the wall it is refused, and pressing it changes nothing.
export const MergeRefusedL: StoryObj = {
  name: "A merge that would leave an L is refused",
  render: draw("merge-refused-l"),
  play: play("merge-refused-l", async (root, [start, selected, refusedStep], reach) => {
    await reach(start);
    await reach(selected, () => tapWall(root, "d1"));
    await reach(refusedStep, () => refused(root, "Merge", "Merge would leave a compartment that isn’t a rectangle."));
  }),
};

export const MergeAcrossSeam: StoryObj = {
  name: "Merge two pieces across a seam",
  render: draw("merge-across-seam"),
  play: play("merge-across-seam", async (root, [start, selected, merged], reach) => {
    await reach(start);
    await reach(selected, () => tapSeam(root, "d1"));
    await reach(merged, () => mergeSeam(root), () => sized(root, "y", ["c1", "c2"]));
  }),
};

export const MergeAcrossSeamTooBig: StoryObj = {
  name: "Merge across a seam, too big for the bed",
  render: draw("merge-across-seam-too-big"),
  play: play("merge-across-seam-too-big", async (root, [start, selected, merged], reach) => {
    await reach(start);
    await reach(selected, () => tapSeam(root, "d3"));
    await reach(merged, () => mergeSeam(root));
  }),
};

export const MergeTJoints: StoryObj = {
  name: "Walls that don't line up meet the joined wall",
  render: draw("merge-t-joints"),
  play: play("merge-t-joints", async (root, [start, selected, merged], reach) => {
    await reach(start);
    await reach(selected, () => tapSeam(root, "d1"));
    await reach(merged, () => mergeSeam(root));
  }),
};

export const MergeChain: StoryObj = {
  name: "Chained merges",
  render: draw("merge-chain"),
  play: play("merge-chain", async (root, [start, frontSeam, front, backSeam, all], reach) => {
    await reach(start);
    await reach(frontSeam, () => tapSeam(root, "d1"));
    await reach(front, () => mergeSeam(root));
    await reach(backSeam, () => tapSeam(root, "d2"));
    await reach(all, () => mergeSeam(root));
  }),
};

export const MergeKeepsNeighbourSeams: StoryObj = {
  name: "A merge that must not move a neighbour's seams",
  render: draw("merge-keeps-neighbour-seams"),
  play: play("merge-keeps-neighbour-seams", async (root, [start, selected, merged], reach) => {
    // The seam at the right compartment's wall (#233), where the plan cuts at the start.
    const seamAt = () => liveOf(root).result.seams.find((s) => s.kind === "divider" && s.dividerId === "d3")?.position;
    let before: number | undefined;
    await reach(start, undefined, async () => {
      before = seamAt();
      await expect(before).toBeDefined();
    });
    await reach(selected, () => tapSeam(root, "d1"));
    await reach(merged, () => mergeSeam(root), () => expect(seamAt()).toBe(before));
  }),
};

// A compartment of a merged piece split from the bar (#226, #253): both parts stay in the piece, the new wall Joined.
export const SplitInMergedPieceColumns: StoryObj = {
  name: "Split into columns inside a merged piece",
  render: draw("split-in-merged-piece-columns"),
  play: play("split-in-merged-piece-columns", async (root, [start, selected, split], reach) => {
    await reach(start);
    await reach(selected, () => tapCell(root, "c1"));
    await reach(split, () => press(root, "Split into columns"), () => sized(root, "x", ["c1", "c5"]));
  }),
};

export const SplitInMergedPieceRows: StoryObj = {
  name: "Split into rows inside a merged piece",
  render: draw("split-in-merged-piece-rows"),
  play: play("split-in-merged-piece-rows", async (root, [start, selected, split], reach) => {
    await reach(start);
    await reach(selected, () => tapCell(root, "c4"));
    await reach(split, () => press(root, "Split into rows"), () => sized(root, "y", ["c4", "c9"]));
  }),
};
