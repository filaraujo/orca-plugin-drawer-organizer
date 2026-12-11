// The Pieces and gaps rung (#237, #260): one story per scenario, two plans, as the
// Splits, Merges and Seams rungs' (story.ts). Actual is a live plan: it starts from
// the scenario's first step and reacts as the editor does (a tap selects a
// compartment, a wall or a gap; the selected compartment's printed piece's walls
// are grips that push or pull the pieces they touch; a gap's bar has Fill and
// Grow). The story's `play`, which Storybook runs as it opens and `npm run
// test:stories` runs headless, drags and taps its way through the steps, checking
// each, so Actual ends where Expected (the last step) is; Start over takes it back
// to step 1 to try by hand. Storybook reads each story's name from the source, so
// it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { liveOf } from "./live.js";
import { atStep, gapIds, press, pushWall, sizeOf, tapGap } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/4 Pieces and gaps", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a compartment and drag its piece's walls, or tap a gap");

/** Compartment `id`'s inner box on the live plan, mm: x, y, width, depth. */
function boxOf(root: HTMLElement, id: string): number[] {
  const c = liveOf(root).result.layout.compartments.find((x) => x.id === id);
  if (!c) throw new Error(`no compartment ${id}`);
  return [c.x, c.y, c.w, c.d];
}

/** Compartments `ids` haven't moved since `before` (their boxes then, by id). */
async function stayed(root: HTMLElement, before: Map<string, number[]>, ids: string[]) {
  for (const id of ids) {
    const was = before.get(id)!;
    const now = boxOf(root, id);
    for (const i of [0, 1, 2, 3]) await expect(now[i], `${id} moved`).toBeCloseTo(was[i], 3);
  }
}

const boxes = (root: HTMLElement, ids: string[]) => new Map(ids.map((id) => [id, boxOf(root, id)]));

export const FirstPushFree: StoryObj = {
  name: "The first wall push turns the layout free",
  render: draw("first-push-free"),
  play: play("first-push-free", async (root, [pair, pushed]) => {
    await atStep(root, pair);
    const [left, right] = [sizeOf(root, "c1", "x"), sizeOf(root, "c2", "x")];
    await pushWall(root, "c1", "right", 30);
    await atStep(root, pushed);
    await expect(sizeOf(root, "c1", "x")).toBeCloseTo(left + 30, 3);
    await expect(sizeOf(root, "c2", "x")).toBeCloseTo(right - 30, 3);
  }),
};

export const Pinwheel: StoryObj = {
  name: "A pinwheel round a gap",
  render: draw("pinwheel"),
  play: play("pinwheel", async (root, [four, pinwheel]) => {
    await atStep(root, four);
    // Front-left c1, back-left c2 above it; front-right c3, back-right c4.
    const before = boxes(root, ["c2", "c3", "c4"]);
    await pushWall(root, "c1", "back", 20);
    await atStep(root, pinwheel);
    await expect(sizeOf(root, "c2", "y")).toBeCloseTo(before.get("c2")![3] - 20, 3);
    await stayed(root, before, ["c3", "c4"]);
  }),
};

export const PushOnlyTouched: StoryObj = {
  name: "Push and pull only the pieces touched",
  render: draw("push-only-touched"),
  play: play("push-only-touched", async (root, [pinwheel, pushed]) => {
    await atStep(root, pinwheel);
    const before = boxes(root, ["c1", "c2", "c4"]);
    const gap = liveOf(root).result.layout.gaps[0];
    await pushWall(root, "c3", "back", 10);
    await atStep(root, pushed);
    await expect(sizeOf(root, "c4", "y")).toBeCloseTo(before.get("c4")![3] - 10, 3);
    await stayed(root, before, ["c1", "c2"]);
    const now = liveOf(root).result.layout.gaps[0];
    await expect(now.w).toBeCloseTo(gap.w, 3);
    await expect(now.d).toBeCloseTo(gap.d - 10, 3);
  }),
};

export const GapFill: StoryObj = {
  name: "A gap opens, then Fill",
  render: draw("gap-fill"),
  play: play("gap-fill", async (root, [pair, opened, filled]) => {
    await atStep(root, pair);
    await pushWall(root, "c2", "back", -40);
    await atStep(root, opened);
    const [gap] = gapIds(root);
    await tapGap(root, gap);
    await press(root, "Fill with new piece");
    await atStep(root, filled);
    // The new piece is selected.
    await expect(liveOf(root).selection).toEqual({ kind: "cell", id: "c3" });
  }),
};

export const GapGrow: StoryObj = {
  name: "Grow over a gap",
  render: draw("gap-grow"),
  play: play("gap-grow", async (root, [opened, grown]) => {
    await atStep(root, opened);
    const [gap] = gapIds(root);
    await tapGap(root, gap);
    await press(root, "Grow B");
    await atStep(root, grown);
    // The piece grown is selected.
    await expect(liveOf(root).selection).toEqual({ kind: "cell", id: "c2" });
  }),
};

export const GapUnder5mm: StoryObj = {
  name: "A gap under 5 mm closes",
  render: draw("gap-under-5mm"),
  play: play("gap-under-5mm", async (root, [pair, pulled]) => {
    await atStep(root, pair);
    const before = boxes(root, ["c1", "c2"]);
    await pushWall(root, "c2", "back", -3);
    await atStep(root, pulled);
    await stayed(root, before, ["c1", "c2"]);
  }),
};
