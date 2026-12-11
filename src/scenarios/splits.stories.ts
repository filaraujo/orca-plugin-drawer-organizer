// The Splits rung (#236, #249): one story per scenario. A live plan starts from
// the scenario's first step and reacts to taps as the editor does (select, the
// action bar, wall drags); the steps are drawn beside it as targets. Each
// story's `play` taps its way through the steps and checks each one; `npm run
// test:stories` runs them headless. Storybook reads each story's name from the
// source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { drawScenario } from "./draw.js";
import { scenario, type Step } from "./index.js";
import { drawLive } from "./live.js";
import { expect } from "storybook/test";
import { atStep, dragWall, liveScale, press, sized, sizeOf, splitSelected, tapCell } from "./play.js";
import { h } from "../app/dom.js";

export default { title: "Plan/1 Splits", tags: ["play"] } satisfies Meta;

/** The live plan from step 1, then the steps and checks as the other rungs draw them. */
const draw = (id: string) => () => {
  const s = scenario(id);
  const el = drawScenario(s);
  el.prepend(h("figure", { class: "sc-step" }, drawLive(s.steps[0].design), h("figcaption", {}, "Try it: from step 1, tap a compartment, then split it")));
  return el;
};

/** A story's play, given its scenario's steps. */
const play =
  (id: string, run: (root: HTMLElement, steps: Step[]) => Promise<void>): StoryObj["play"] =>
  ({ canvasElement }) =>
    run(canvasElement, scenario(id).steps);

export const EmptyTray: StoryObj = {
  name: "Empty tray",
  render: draw("empty-tray"),
  play: play("empty-tray", async (root, [start]) => {
    await atStep(root, start);
    await tapCell(root, "c1");
  }),
};

export const Split1x2: StoryObj = {
  name: "1 × 2",
  render: draw("split-1x2"),
  play: play("split-1x2", async (root, [start, cols]) => {
    await atStep(root, start);
    const depth = sizeOf(root, "c1", "y");
    await tapCell(root, "c1");
    await press(root, "Split into columns");
    await atStep(root, cols);
    await sized(root, "x", ["c1", "c2"]);
    await sized(root, "y", ["c1", "c2"], depth);
    // The divider drags as in the editor: 20 mm right, snapped to 0.5 %.
    const width = sizeOf(root, "c1", "x");
    await dragWall(root, "d1", 20 * liveScale(root));
    await expect(sizeOf(root, "c1", "x")).toBeGreaterThan(width + 15);
    await expect(sizeOf(root, "c1", "x") + sizeOf(root, "c2", "x")).toBeCloseTo(2 * width, 3);
  }),
};

// The plan has no By size split: the inspector's Split runs at 60 mm, then at 80 on what's left.
export const Split1x3Mm: StoryObj = {
  name: "1 × 3 by mm",
  render: draw("split-1x3-mm"),
  play: play("split-1x3-mm", async (root, [start, split]) => {
    await atStep(root, start);
    await tapCell(root, "c1");
    await splitSelected(root, "x", { mode: "mm", mm: 60 });
    await tapCell(root, "c2");
    await splitSelected(root, "x", { mode: "mm", mm: 80 });
    await atStep(root, split);
    await sized(root, "x", ["c1"], 60);
    await sized(root, "x", ["c2"], 80);
  }),
};

export const Split2x2: StoryObj = {
  name: "2 × 2",
  render: draw("split-2x2"),
  play: play("split-2x2", async (root, [start, rows, quarters]) => {
    await atStep(root, start);
    await tapCell(root, "c1");
    await press(root, "Split into rows");
    await atStep(root, rows);
    await tapCell(root, "c1");
    await press(root, "Split into columns");
    await tapCell(root, "c2");
    await press(root, "Split into columns");
    await atStep(root, quarters);
    await sized(root, "x", ["c1", "c2", "c3", "c4"]);
    await sized(root, "y", ["c1", "c2", "c3", "c4"]);
  }),
};

// Three rows at once is the inspector's Split (equal parts, 3): the bar splits only in two.
export const Nested: StoryObj = {
  name: "Nested splits",
  render: draw("split-nested"),
  play: play("split-nested", async (root, [cols, leftRows, frontLeft]) => {
    await atStep(root, cols);
    await tapCell(root, "c1");
    await splitSelected(root, "y", { mode: "equal", n: 3 });
    await atStep(root, leftRows);
    await tapCell(root, "c1");
    await press(root, "Split into columns");
    await atStep(root, frontLeft);
    await sized(root, "y", ["c1", "c3", "c4"]);
    await sized(root, "x", ["c1", "c5"]);
  }),
};
