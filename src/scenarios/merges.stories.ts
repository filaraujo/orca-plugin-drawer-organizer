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
import { mergeCells } from "../core/index.js";
import { h } from "../app/dom.js";
import { drawPlan } from "./draw.js";
import { scenario, type Step } from "./index.js";
import { BAR_ROOM, drawLive, liveOf } from "./live.js";
import { atStep, press, refused, sized, sizeOf, tapSeam, tapWall } from "./play.js";

export default { title: "Plan/2 Merges", tags: ["play"] } satisfies Meta;

/** Actual, the live plan, and Expected, the last step, side by side; then what to check. */
const draw = (id: string) => () => {
  const s = scenario(id);
  const last = s.steps[s.steps.length - 1];
  const live = drawLive(s.steps[0].design);
  const expected = drawPlan(last.design, last.select);
  expected.style.marginTop = `${BAR_ROOM}px`;
  const startOver = h("button", { type: "button", class: "sc-reset", onClick: () => liveOf(live.parentElement!).reset() }, "Start over");
  return h(
    "div",
    { class: "sc" },
    h(
      "div",
      { class: "sc-steps" },
      h("figure", { class: "sc-step" }, live, h("figcaption", {}, "Actual: tap a wall or a seam, then Merge ", startOver)),
      h("figure", { class: "sc-step" }, expected, h("figcaption", {}, `Expected: ${last.label}`)),
    ),
    h("div", { class: "sc-check" }, h("p", { class: "h" }, "Check"), h("ul", {}, ...s.check.map((c) => h("li", {}, c)))),
  );
};

/** A story's play, given its scenario's steps. */
const play =
  (id: string, run: (root: HTMLElement, steps: Step[]) => Promise<void>): StoryObj["play"] =>
  ({ canvasElement }) =>
    run(canvasElement, scenario(id).steps);

/** Merge on the seam on divider `id`: tap its line, then the bar's Merge; nothing stays selected (#222). */
async function mergeSeam(root: HTMLElement, id: string) {
  await tapSeam(root, id);
  await press(root, "Merge");
  await expect(liveOf(root).selection).toBeNull();
}

export const MergeInPiece: StoryObj = {
  name: "Merge two compartments in a piece",
  render: draw("merge-in-piece"),
  play: play("merge-in-piece", async (root, [start, merged]) => {
    await atStep(root, start);
    const width = sizeOf(root, "c3", "x");
    await tapWall(root, "d1");
    await press(root, "Merge");
    // The merged compartment stays selected, as in the editor.
    await expect(liveOf(root).selection).toEqual({ kind: "cell", id: "c1" });
    await atStep(root, merged);
    // The right one as it was (#241).
    await sized(root, "x", ["c3"], width);
    await expect(sizeOf(root, "c1", "x")).toBeGreaterThan(2 * width);
  }),
};

// Since #202 the bar's Merge never leaves an L: it is refused on the wall, and the play merges
// the two as designs from before it did (`mergeCells`), for the plan to draw.
export const MergeLeavesL: StoryObj = {
  name: "A merge that leaves an L",
  render: draw("merge-leaves-l"),
  play: play("merge-leaves-l", async (root, [start, l]) => {
    await atStep(root, start);
    await tapWall(root, "d1");
    await refused(root, "Merge", "Merge would leave a compartment that isn’t a rectangle.");
    const live = liveOf(root);
    await expect(live.edit(mergeCells(live.design.layout, ["c1", "c2"], live.design.wall)), "merge c1 and c2").toBe(true);
    await atStep(root, l);
  }),
};

export const MergeAcrossSeam: StoryObj = {
  name: "Merge two pieces across a seam",
  render: draw("merge-across-seam"),
  play: play("merge-across-seam", async (root, [start, merged]) => {
    await atStep(root, start);
    await mergeSeam(root, "d1");
    await atStep(root, merged);
    await sized(root, "y", ["c1", "c2"]);
  }),
};

export const MergeAcrossSeamTooBig: StoryObj = {
  name: "Merge across a seam, too big for the bed",
  render: draw("merge-across-seam-too-big"),
  play: play("merge-across-seam-too-big", async (root, [start, merged]) => {
    await atStep(root, start);
    await mergeSeam(root, "d3");
    await atStep(root, merged);
  }),
};

export const MergeTJoints: StoryObj = {
  name: "Walls that don't line up meet the joined wall",
  render: draw("merge-t-joints"),
  play: play("merge-t-joints", async (root, [start, merged]) => {
    await atStep(root, start);
    await mergeSeam(root, "d1");
    await atStep(root, merged);
  }),
};

export const MergeChain: StoryObj = {
  name: "Chained merges",
  render: draw("merge-chain"),
  play: play("merge-chain", async (root, [start, front, all]) => {
    await atStep(root, start);
    await mergeSeam(root, "d1");
    await atStep(root, front);
    await mergeSeam(root, "d2");
    await atStep(root, all);
  }),
};

export const MergeKeepsNeighbourSeams: StoryObj = {
  name: "A merge that must not move a neighbour's seams",
  render: draw("merge-keeps-neighbour-seams"),
  play: play("merge-keeps-neighbour-seams", async (root, [start, merged]) => {
    await atStep(root, start);
    // The seam at the right compartment's wall (#233), where the plan cuts at the start.
    const seamAt = () => liveOf(root).result.seams.find((s) => s.kind === "divider" && s.dividerId === "d3")?.position;
    const before = seamAt();
    await expect(before).toBeDefined();
    await mergeSeam(root, "d1");
    await atStep(root, merged);
    await expect(seamAt()).toBe(before);
  }),
};
