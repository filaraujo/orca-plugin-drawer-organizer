// The Older designs rung (#237, #264): one story per scenario, two plans, as the
// Splits, Merges, Seams and Pieces and gaps rungs' (story.ts). Actual is a live
// plan: it starts from the scenario's first step and reacts as the editor does.
// The story's `play`, which Storybook runs as it opens and `npm run test:stories`
// runs headless, opens the scenario's v2 file as the editor opens one and checks
// it, so Actual ends where Expected (the last step) is: every compartment a
// rectangle, no wall moved. Start over takes it back to step 1 to try by hand.
// Storybook reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { layoutOf, type Design, type LayoutNode, type Rect } from "../core/index.js";
import { liveOf } from "./live.js";
import { atStep, openFile, sized, sizeOf } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/5 Older designs", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "the v2 file opened; tap and edit as in the editor");

/** No compartment on the live plan an L or notched. */
async function rectangles(root: HTMLElement) {
  const shaped = liveOf(root).result.layout.compartments.filter((c) => c.parts).map((c) => c.id);
  await expect(shaped, "compartments that aren't rectangles").toEqual([]);
}

const footprint = (v: Rect & { pieces?: Rect[] }): Rect[] => v.pieces ?? [v];

/** The area rects `rs` (not overlapping) share with rect `r`. */
const shared = (r: Rect, rs: Rect[]) =>
  rs.reduce((a, q) => a + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.d, q.y + q.d) - Math.max(r.y, q.y)), 0);

/** Every wall of v2 file `file`, as that plugin built it, still stands where it did on the live plan, under one wall or more. */
async function unmoved(root: HTMLElement, file: string) {
  const now = liveOf(root).result.layout.dividers.flatMap(footprint);
  for (const v of layoutOf(JSON.parse(file) as Design).dividers) {
    for (const r of footprint(v)) await expect(Math.abs(shared(r, now) - r.w * r.d) < 1e-3, `${v.id} moved`).toBe(true);
  }
}

/** Whether a layout holds a crossing link. */
const linked = (n: LayoutNode): boolean => n.kind === "split" && (n.dividers.some((d) => d.links?.length) || n.children.some(linked));

export const OlderSteppedWall: StoryObj = {
  name: "A stepped wall from a v2 file",
  render: draw("older-stepped-wall"),
  play: play("older-stepped-wall", async (root, [rows, v2], reach) => {
    await reach(rows);
    await reach(
      v2,
      () => openFile(root, v2.file!),
      async () => {
        await rectangles(root);
        await unmoved(root, v2.file!);
        // Straightened rows first (#266): one row wall right across, each row's column wall where it stood;
        // front left 20 mm wider, front right 20 mm narrower.
        const walls = liveOf(root).result.layout.dividers;
        await expect(walls.filter((v) => v.axis === "y")).toHaveLength(1);
        await expect(walls.filter((v) => v.axis === "x" && !v.pieces)).toHaveLength(2);
        await expect(sizeOf(root, "c1", "x")).toBeCloseTo(sizeOf(root, "c3", "x") + 20, 3);
        await expect(sizeOf(root, "c2", "x")).toBeCloseTo(sizeOf(root, "c4", "x") - 20, 3);
      },
    );
  }),
};

export const OlderNotchedMerge: StoryObj = {
  name: "A merged L from a v2 file",
  render: draw("older-notched-merge"),
  play: play("older-notched-merge", async (root, [grid, v2], reach) => {
    await reach(grid);
    const column = sizeOf(root, "c4", "x");
    await reach(
      v2,
      () => openFile(root, v2.file!),
      async () => {
        await rectangles(root);
        await unmoved(root, v2.file!);
        // The front row whole; back left and back right as they were.
        await expect(sizeOf(root, "c1", "x")).toBeGreaterThan(2 * column);
        await sized(root, "x", ["c2", "c4"], column);
      },
    );
  }),
};

export const OlderCrossingLinks: StoryObj = {
  name: "Crossing links dropped on load",
  render: draw("older-crossing-links"),
  play: play("older-crossing-links", async (root, [grid, v2], reach) => {
    await reach(grid);
    // Not a design file: nothing opens, the plan as it was.
    await reach({ ...grid, label: "A file that isn't a design opens nothing" }, () =>
      expect(liveOf(root).open("{ not json"), "a bad file opens").toBe(false),
    );
    await reach(
      v2,
      () => openFile(root, v2.file!),
      async () => {
        await rectangles(root);
        // The link gone, nothing moved.
        await expect(linked(liveOf(root).design.layout), "a crossing link").toBe(false);
        await unmoved(root, v2.file!);
        await atStep(root, grid);
      },
    );
  }),
};
