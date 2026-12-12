// The Hard cases rung (#237): one story per scenario, two plans, as the other
// interactive rungs' (story.ts). Actual is a live plan: it starts from the
// scenario's first step and reacts as the editor does (a tap, the action bar, a
// design file opened). The story's `play`, which Storybook runs as it opens and
// `npm run test:stories` runs headless, taps or opens its way through the steps,
// checking each, so Actual ends where Expected (the last step) is; Start over
// takes it back to step 1 to try by hand. Storybook reads each story's name from
// the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { planInput } from "../app/planinput.js";
import { liveOf } from "./live.js";
import { atStep, openFile, press, refused, setSeamMode, sized, tapCell, tapWall } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/6 Hard cases", tags: ["play"] } satisfies Meta;

const draw = (id: string, hint = "tap a compartment, then Split") => drawActual(id, hint);
const opening = (id: string) => draw(id, "the empty drawer, then the file opened; tap and edit as in the editor");

/** The live plan's dashed seams: forced floor seams, and stepped seams' stretches through a floor (#242). */
const dashed = (root: HTMLElement) => {
  const { design, result } = liveOf(root);
  const p = planInput(design, result, null);
  return { forced: p.forcedSeams.length, floor: p.floorSeams?.length ?? 0 };
};

/** Split compartment `id` in two across the width, as a person would: tap it, then the bar's Split into columns. */
async function splitColumns(root: HTMLElement, id: string) {
  await tapCell(root, id);
  await press(root, "Split into columns");
}

export const BedSmaller: StoryObj = {
  name: "A bed smaller than the drawer",
  render: draw("bed-smaller"),
  play: play("bed-smaller", async (root, [empty, split]) => {
    // Floor seams both ways, four tiles; split, the cut across the width on the divider, the one across the depth still dashed.
    await atStep(root, empty);
    await splitColumns(root, "c1");
    await atStep(root, split);
    await sized(root, "x", ["c1", "c2"]);
  }),
};

export const Seed57: StoryObj = {
  name: "seed57: a floor seam along a jog",
  render: opening("seed57"),
  play: play("seed57", async (root, [empty, seed]) => {
    await atStep(root, empty);
    await openFile(root, seed.file!);
    await atStep(root, seed);
    // The forced seam across the left, and one through the long middle compartment's floor (#242).
    await expect(dashed(root)).toEqual({ forced: 1, floor: 1 });
  }),
};

export const Seed40: StoryObj = {
  name: "seed40: a floor seam across a short jog",
  render: opening("seed40"),
  play: play("seed40", async (root, [empty, seed]) => {
    await atStep(root, empty);
    await openFile(root, seed.file!);
    await atStep(root, seed);
    // The 2 mm stretch still walls the seam: no floor seam through a compartment (#243).
    await expect(dashed(root).floor).toBe(0);
  }),
};

export const OversizeCompartment: StoryObj = {
  name: "A compartment wider than the bed",
  render: draw("oversize-compartment"),
  play: play("oversize-compartment", async (root, [one, two]) => {
    await atStep(root, one);
    await splitColumns(root, "c1");
    // The cut on the divider: no floor seam, no warning.
    await atStep(root, two);
    await sized(root, "x", ["c1", "c2"]);
  }),
};

export const SeamNotPossible: StoryObj = {
  name: "A Split wall no cut can follow",
  render: draw("seam-not-possible", "tap a wall; Split and Joined are the inspector's"),
  play: play("seam-not-possible", async (root, [rows, split, joined]) => {
    await atStep(root, rows);
    // The bar's Separate needs a divider across the whole piece: the front wall ends at the row wall.
    await tapWall(root, "d2");
    await refused(root, "Separate", "Separate needs a divider across the whole piece.");
    // Split and Joined: the inspector's, which the plan has no control for since #202.
    await setSeamMode(root, "d2", "on");
    await atStep(root, split);
    await setSeamMode(root, "d1", "off");
    await atStep(root, joined);
    await expect(liveOf(root).result.warnings.map((w) => w.kind)).toEqual(["seamNotPossible"]);
  }),
};
