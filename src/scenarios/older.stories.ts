// The Older designs rung (#237, #278): one story per scenario, two plans, as the
// Splits, Merges, Seams and Pieces and gaps rungs' (story.ts). Actual is a live
// plan: it starts from the scenario's first step and reacts as the editor does.
// The story's `play`, which Storybook runs as it opens and `npm run test:stories`
// runs headless, opens the scenario's v2 file as the editor opens one and checks
// it, so Actual ends where Expected (the last step) is: simplified, every wall
// straight, no merge, no link. Start over takes it back to step 1 to try by hand.
// Storybook reads each story's name from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { layoutOf, openDesign, type Design, type Rect } from "../core/index.js";
import { liveOf } from "./live.js";
import { atStep, openFile, sized, sizeOf } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/5 Older designs", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "the v2 file opened; tap and edit as in the editor");

/** Opening v2 file `file` simplified it, and the live plan shows it with no problem. */
async function simplified(root: HTMLElement, file: string) {
  await expect(openDesign(file).simplified, "the file simplified").toBe(true);
  await expect(liveOf(root).result.warnings.filter((w) => w.kind === "seamNotPossible"), "seam warnings").toEqual([]);
}

/** The area rects `rs` (not overlapping) share with rect `r`. */
const shared = (r: Rect, rs: Rect[]) =>
  rs.reduce((a, q) => a + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.d, q.y + q.d) - Math.max(r.y, q.y)), 0);

/** Every wall of v2 file `file` in line, as its divider stands, still stands there on the live plan, under one wall or more. */
async function unmoved(root: HTMLElement, file: string) {
  const now = liveOf(root).result.layout.dividers;
  for (const v of layoutOf(JSON.parse(file) as Design).dividers) await expect(Math.abs(shared(v, now) - v.w * v.d) < 1e-3, `${v.id} moved`).toBe(true);
}

/** The live design's layout holds `field` (a field only an older version stored). */
const holds = (root: HTMLElement, field: string) => JSON.stringify(liveOf(root).design.layout).includes(`"${field}"`);

export const OlderSteppedWall: StoryObj = {
  name: "A stepped wall from a v2 file",
  render: draw("older-stepped-wall"),
  play: play("older-stepped-wall", async (root, [rows, v2], reach) => {
    await reach(rows);
    await reach(
      v2,
      () => openFile(root, v2.file!),
      async () => {
        await simplified(root, v2.file!);
        await expect(holds(root, "segments"), "a moved segment").toBe(false);
        await unmoved(root, v2.file!);
        // The column wall straight where it stood: the front-left compartment as wide as the back-left one.
        await expect(sizeOf(root, "c1", "x")).toBeCloseTo(sizeOf(root, "c3", "x"), 3);
        await atStep(root, rows);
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
        await simplified(root, v2.file!);
        await expect(holds(root, "into"), "a merged cell").toBe(false);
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
        await simplified(root, v2.file!);
        // The link gone, nothing moved.
        await expect(holds(root, "links"), "a crossing link").toBe(false);
        await unmoved(root, v2.file!);
        await atStep(root, grid);
      },
    );
  }),
};
