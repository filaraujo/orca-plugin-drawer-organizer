// The Size walls rung (#134): one story per scenario, two plans, as the other rungs' (story.ts),
// Actual with the Selection panel's Size section under it: the selected compartment's W and D
// boxes and its wall picker, worked out by the editor's own code (sizerows.ts). A tap on the plan
// selects; a zone of the picker picks the wall that moves; a size typed moves it. The story's
// `play`, which Storybook runs as it opens and `npm run test:stories` runs headless, checks the
// picker at each tap (each wall's state, the zones offered, the one checked), what the plan marks
// for it, and types the size, so Actual ends where Expected (the last step) is. Storybook reads
// each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent } from "storybook/test";
import type { Axis } from "../core/index.js";
import { canMove } from "../app/resize.js";
import { WALL_NAMES, type WallKey, type WallState } from "../app/wallpicture.js";
import { liveOf } from "./live.js";
import { sizeOf, tapCell } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/8 Size walls", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a compartment, pick a wall on the Size picture, type a size", { size: true });

const KEYS: WallKey[] = ["x0", "x1", "y0", "y1"];

/** The Size section's wall picker under the live plan. */
function pickerOf(root: HTMLElement): SVGSVGElement {
  const svg = root.querySelector<SVGSVGElement>(".sc-sizes .wpic");
  if (!svg) throw new Error("no wall picker: no Size section");
  return svg;
}

/**
 * The picker shows `want`, every wall's state (left, right, front, back): a zone offered for each wall
 * that can move, checked on the one that moves, none for a fixed or drawer wall.
 */
async function picker(root: HTMLElement, want: Record<WallKey, WallState>) {
  const svg = pickerOf(root);
  for (const k of KEYS) await expect(svg.querySelector(`line[data-wall="${k}"]`)?.getAttribute("data-state"), `${WALL_NAMES[k]} wall`).toBe(want[k]);
  const zones = Object.fromEntries([...svg.querySelectorAll<SVGGElement>("g.zone")].map((z) => [z.dataset.wall, z.getAttribute("aria-checked")]));
  const offered = Object.fromEntries(KEYS.filter((k) => want[k] === "free" || want[k] === "moving").map((k) => [k, String(want[k] === "moving")]));
  await expect(zones, "the zones offered, checked on the wall that moves").toEqual(offered);
}

/** Pick wall `key` on the picker, as a click on its zone does: it moves after. */
async function pickWall(root: HTMLElement, key: WallKey) {
  const zone = pickerOf(root).querySelector(`g.zone[data-wall="${key}"]`);
  if (!zone) throw new Error(`no zone for the ${WALL_NAMES[key].toLowerCase()} wall`);
  await userEvent.click(zone);
  await expect(pickerOf(root).querySelector(`line[data-wall="${key}"]`)?.getAttribute("data-state"), `${WALL_NAMES[key]} wall`).toBe("moving");
}

/** The Size row on `axis` moves divider `id` (or, `"piece"`, its piece's own wall, #214), resizing `resizes`; the plan hatches them. */
async function moves(root: HTMLElement, axis: Axis, id: string, resizes: string[]) {
  const row = liveOf(root).sizeRows.find((x) => x.axis === axis);
  if (!row) throw new Error(`no ${axis === "x" ? "W" : "D"} row`);
  const w = row.walls[row.side];
  if (!canMove(w)) throw new Error("the wall picked can't move");
  await expect(w.piece ? "piece" : w.dividerId, "the wall that moves").toBe(id);
  await expect([...w.resizes].sort(), "the compartments it resizes").toEqual([...resizes].sort());
}

/** The selected piece's wall grips marked on (the wall a Size row moves, #214), by side. */
function gripsOn(root: HTMLElement): string[] {
  const sides = ["left", "right", "front", "back"];
  return [...root.querySelectorAll(".sc-live rect.piece-grip.on")].map((g) => sides[Number(g.nextElementSibling?.getAttribute("data-piece-wall"))]);
}

/** Type `mm` in the W (`x`) or D (`y`) box and leave it, as a person commits a size: it takes. */
async function typeSize(root: HTMLElement, axis: Axis, mm: number) {
  const box = root.querySelector<HTMLInputElement>(`.sc-sizes input[aria-label="${axis === "x" ? "Width" : "Depth"}"]`);
  if (!box) throw new Error(`no ${axis === "x" ? "W" : "D"} box`);
  await userEvent.clear(box);
  await userEvent.type(box, String(Math.round(mm * 100) / 100));
  box.blur();
  await expect(liveOf(root).sizeError, "the size takes").toBeNull();
}

export const DefaultWall: StoryObj = {
  name: "The right / back wall moves by default",
  render: draw("size-default-wall"),
  play: play("size-default-wall", async (root, [columns, selected, typed], reach) => {
    await reach(columns, undefined, () => expect(root.querySelector(".sc-sizes .wpic"), "no picker with nothing selected").toBeNull());
    await reach(
      selected,
      () => tapCell(root, "c1"),
      async () => {
        // Its other three sides are against the drawer's walls: only d1 moves, and there is no D box.
        await picker(root, { x0: "drawer", x1: "moving", y0: "drawer", y1: "drawer" });
        await moves(root, "x", "d1", ["c2"]);
        await expect(liveOf(root).sizeRows.map((x) => x.axis), "a W row only").toEqual(["x"]);
        await expect(root.querySelectorAll(".sc-live rect.resized").length, "c2 hatched").toBeGreaterThan(0);
        await expect(gripsOn(root), "no piece wall moves").toEqual([]);
      },
    );
    await reach(typed, () => typeSize(root, "x", 80));
  }),
};

export const PickLeft: StoryObj = {
  name: "Pick the left wall instead",
  render: draw("size-pick-left"),
  play: play("size-pick-left", async (root, [columns, selected, typed], reach, step) => {
    await reach(columns);
    await reach(
      selected,
      () => tapCell(root, "c2"),
      async () => {
        await picker(root, { x0: "free", x1: "moving", y0: "drawer", y1: "drawer" });
        await moves(root, "x", "d2", ["c3"]);
      },
    );
    await step("Pick the left wall", async () => {
      await pickWall(root, "x0");
      await picker(root, { x0: "moving", x1: "free", y0: "drawer", y1: "drawer" });
      await moves(root, "x", "d1", ["c1"]);
    });
    await step("The pick is kept for c2", async () => {
      await tapCell(root, "c3");
      await picker(root, { x0: "moving", x1: "drawer", y0: "drawer", y1: "drawer" });
      await tapCell(root, "c2");
      await picker(root, { x0: "moving", x1: "free", y0: "drawer", y1: "drawer" });
    });
    const c3 = sizeOf(root, "c3", "x");
    await reach(
      typed,
      () => typeSize(root, "x", 100),
      () => expect(sizeOf(root, "c3", "x"), "c3 doesn't move").toBeCloseTo(c3, 3),
    );
  }),
};

export const BothAxes: StoryObj = {
  name: "W and D each pick their own wall",
  render: draw("size-both-axes"),
  play: play("size-both-axes", async (root, [grid, selected, typed], reach, step) => {
    await reach(grid);
    await reach(
      selected,
      () => tapCell(root, "c4"),
      async () => {
        await picker(root, { x0: "free", x1: "moving", y0: "free", y1: "moving" });
        await moves(root, "x", "d2", ["c2", "c3", "c5"]);
        await moves(root, "y", "d4", ["c5"]);
      },
    );
    await step("Pick the left wall, then the front", async () => {
      await pickWall(root, "x0");
      await picker(root, { x0: "moving", x1: "free", y0: "free", y1: "moving" });
      await pickWall(root, "y0");
      await picker(root, { x0: "moving", x1: "free", y0: "moving", y1: "free" });
      // d1 runs the whole depth: the middle column's other compartments move with it.
      await moves(root, "x", "d1", ["c1", "c2", "c5"]);
      await moves(root, "y", "d3", ["c2"]);
    });
    await reach(typed, async () => {
      await typeSize(root, "x", 90);
      await typeSize(root, "y", 90);
    });
  }),
};

export const BlockedWalls: StoryObj = {
  name: "A wall that can't move isn't offered",
  render: draw("size-blocked-walls"),
  play: play("size-blocked-walls", async (root, [start, c2], reach) => {
    await reach(start);
    await reach(
      c2,
      () => tapCell(root, "c2"),
      async () => {
        // d1 has no room: c1 and c2 are both 5 mm.
        await picker(root, { x0: "fixed", x1: "moving", y0: "drawer", y1: "drawer" });
        // c3 is set in mm in a split of its own: d2 resizes it all the same, c4 stays.
        await moves(root, "x", "d2", ["c3"]);
        // Where the fixed wall's zone would be, nothing to pick.
        await expect(pickerOf(root).querySelector('g.zone[data-wall="x0"]')).toBeNull();
      },
    );
  }),
};

export const PieceWall: StoryObj = {
  name: "A side on its piece's own wall moves that wall",
  render: draw("size-piece-wall"),
  play: play("size-piece-wall", async (root, [pieces, selected, typed], reach) => {
    await reach(pieces);
    await reach(
      selected,
      () => tapCell(root, "c1"),
      async () => {
        // Its other sides are against the drawer's walls: the seam's is the only wall that moves.
        await picker(root, { x0: "drawer", x1: "moving", y0: "drawer", y1: "drawer" });
        await moves(root, "x", "piece", ["c2"]);
        await expect(gripsOn(root)).toEqual(["right"]);
      },
    );
    const width = sizeOf(root, "c1", "x");
    await reach(typed, () => typeSize(root, "x", width + 30));
  }),
};

export const PulledWall: StoryObj = {
  name: "A piece wall pulled off the drawer's still moves",
  render: draw("size-pulled-wall"),
  play: play("size-pulled-wall", async (root, [opened, selected, typed], reach) => {
    await reach(opened);
    await reach(
      selected,
      () => tapCell(root, "c2"),
      async () => {
        await picker(root, { x0: "moving", x1: "drawer", y0: "drawer", y1: "moving" });
        await moves(root, "y", "piece", []);
        await expect(gripsOn(root)).toEqual(["left", "back"]);
      },
    );
    const depth = sizeOf(root, "c2", "y");
    await reach(typed, () => typeSize(root, "y", depth + 20));
  }),
};

export const JoinedWall: StoryObj = {
  name: "A divider inside a free piece (#289)",
  render: draw("size-joined-wall"),
  play: play("size-joined-wall", async (root, [pieces, selected, typed], reach) => {
    await reach(pieces);
    await reach(
      selected,
      () => tapCell(root, "c3"),
      async () => {
        // d2, inside the free piece, is the only wall that moves: before #289 it was drawn fixed, and c3 had no W box.
        await picker(root, { x0: "moving", x1: "drawer", y0: "drawer", y1: "drawer" });
        await moves(root, "x", "d2", ["c2"]);
      },
    );
    const [width, c1] = [sizeOf(root, "c3", "x"), sizeOf(root, "c1", "x")];
    await reach(
      typed,
      () => typeSize(root, "x", width + 20),
      () => expect(sizeOf(root, "c1", "x"), "c1 doesn't move").toBeCloseTo(c1, 3),
    );
  }),
};

export const MergedColumns: StoryObj = {
  name: "A wall between two merged pieces' columns moves",
  render: draw("size-merged-columns"),
  play: play("size-merged-columns", async (root, [pieces, selected, typed], reach, step) => {
    await reach(pieces);
    await reach(
      selected,
      () => tapCell(root, "c2"),
      async () => {
        // d1, between the two pieces' splits, was drawn fixed: d5, in mm, held c2's width.
        await picker(root, { x0: "free", x1: "moving", y0: "drawer", y1: "moving" });
        await moves(root, "x", "d5", ["c4"]);
      },
    );
    await step("Pick the left wall", async () => {
      await pickWall(root, "x0");
      await picker(root, { x0: "moving", x1: "free", y0: "drawer", y1: "moving" });
      await moves(root, "x", "d1", ["c3"]);
    });
    const [width, c1, c4] = [sizeOf(root, "c2", "x"), sizeOf(root, "c1", "x"), sizeOf(root, "c4", "x")];
    await reach(
      typed,
      () => typeSize(root, "x", width + 20),
      async () => {
        await expect(sizeOf(root, "c1", "x"), "c1 doesn't move").toBeCloseTo(c1, 3);
        await expect(sizeOf(root, "c4", "x"), "c4 doesn't move").toBeCloseTo(c4, 3);
      },
    );
  }),
};
