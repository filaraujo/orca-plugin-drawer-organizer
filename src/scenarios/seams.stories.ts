// The Seams rung (#237, #257): one story per scenario, two plans, as the Splits
// and Merges rungs' (story.ts). Actual is a live plan: it starts from the
// scenario's first step and reacts to taps as the editor does (a wall, a seam,
// the action bar's Separate and Join). The story's `play`, which Storybook runs
// as it opens and `npm run test:stories` runs headless, taps its way through the
// steps, checking each, so Actual ends where Expected (the last step) is; Start
// over takes it back to step 1 to try by hand. Storybook reads each story's name
// from the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { layoutOf } from "../core/index.js";
import { liveOf } from "./live.js";
import { press, refused, setSeamMode, sized, sizeOf, tapSeam, tapWall } from "./play.js";
import { backStretch } from "./seams.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/3 Seams", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a wall or a seam, then Separate or Join");

/** Divider `id`'s seam on the live plan, Split (`on`) or the tile plan's (`auto`); undefined where it is a plain wall. */
const seamOn = (root: HTMLElement, id: string) => {
  const v = liveOf(root).result.layout.dividers.find((x) => x.id === id);
  return v?.seam ? v.seamMode : undefined;
};

/** Whether the wall between compartments `low` and `high` on the live plan is a seam (#259): false where it is joined. */
const seamBetween = (root: HTMLElement, low: string, high: string) => {
  const { design, result } = liveOf(root);
  const seg = layoutOf(design).segments.find((x) => x.cells[0] === low && x.cells[1] === high);
  const v = result.layout.dividers.find((x) => x.id === seg?.dividerId);
  if (!v) throw new Error(`no wall ${low}|${high}`);
  return v.parts?.find((q) => q.keys.includes(`${low}|${high}`))?.seam ?? v.seam;
};

/** Separate on wall `id`: tap it, then the bar's Separate; the new seam stays selected. */
async function separateWall(root: HTMLElement, id: string) {
  await tapWall(root, id);
  await press(root, "Separate");
  await expect(liveOf(root).selection).toEqual({ kind: "divider", id });
}

/** After a join behind on the middle seam (#259): no seam between D and E there; the seam in front as it was. */
async function joinedBehind(root: HTMLElement) {
  for (const [a, b] of [["c4", "c7"], ["c5", "c8"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(false);
  for (const [a, b] of [["c1", "c2"], ["c3", "c6"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(true);
}

export const SeamModes: StoryObj = {
  name: "Auto, Split and Joined on one divider",
  render: draw("seam-modes"),
  play: play("seam-modes", async (root, [auto, split, joined], reach) => {
    await reach(auto);
    await reach(split, () => separateWall(root, "d1"), () => expect(seamOn(root, "d1")).toBe("on"));
    // Joined: the inspector's, which the plan has no control for since #202.
    await reach(joined, () => setSeamMode(root, "d1", "off"), () => expect(seamOn(root, "d1")).toBeUndefined());
  }),
};

export const SeamJoinedTooBig: StoryObj = {
  name: "Joined on a tray too wide for the bed",
  render: draw("seam-joined-too-big"),
  play: play("seam-joined-too-big", async (root, [auto, joined], reach) => {
    await reach(auto, undefined, async () => {
      // Over the bed, the tile plan cuts along the divider.
      await expect(seamOn(root, "d1")).toBe("auto");
      await expect(liveOf(root).result.tiles).toHaveLength(2);
    });
    await reach(joined, () => setSeamMode(root, "d1", "off"), () => expect(seamOn(root, "d1")).toBeUndefined());
  }),
};

export const SeamNestedEnable: StoryObj = {
  name: "Split on a nested divider turns its parent on too",
  render: draw("seam-nested-enable"),
  play: play("seam-nested-enable", async (root, [start, split], reach, step) => {
    await reach(start);
    // The bar's Separate needs a divider across the whole piece: the row divider ends at the column one.
    await step("Separate refused on the row divider", async () => {
      await tapWall(root, "d2");
      await refused(root, "Separate", "Separate needs a divider across the whole piece.");
    });
    // Split: the inspector's, which the plan has no control for since #202.
    await reach(
      split,
      () => setSeamMode(root, "d2", "on"),
      async () => {
        await expect(seamOn(root, "d2")).toBe("on");
        await expect(seamOn(root, "d1")).toBe("on");
      },
    );
  }),
};

export const SeparateOnlyThatPiece: StoryObj = {
  name: "Separate splits only that piece",
  render: draw("separate-only-that-piece"),
  play: play("separate-only-that-piece", async (root, [start, parted, joined], reach) => {
    await reach(start);
    await reach(parted, () => separateWall(root, "d5"));
    await reach(
      joined,
      async () => {
        // B | C: Join applies to all of it, so a tap selects it whole.
        await tapSeam(root, "d5");
        // The middle seam parts A from B and C in front and D from E behind (#259): a tap behind selects
        // only that stretch, and Join there makes D and E one piece, the seam kept.
        await tapSeam(root, "d1", backStretch);
        await press(root, "Join");
        await expect(liveOf(root).selection).toBeNull();
      },
      () => joinedBehind(root),
    );
  }),
};

export const JoinAutoStretch: StoryObj = {
  name: "Join on a stretch of an auto seam",
  render: draw("join-auto-stretch"),
  play: play("join-auto-stretch", async (root, [start, joined], reach) => {
    await reach(start, undefined, () => expect(seamOn(root, "d1")).toBe("auto"));
    await reach(
      joined,
      async () => {
        // C | D, the middle seam behind (#259): selectable with no Separate first, and Join there.
        await tapSeam(root, "d1", backStretch);
        await press(root, "Join");
        await expect(liveOf(root).selection).toBeNull();
      },
      () => joinedBehind(root),
    );
  }),
};

export const JoinTooBig: StoryObj = {
  name: "Join where the joined piece is too big for the bed",
  render: draw("join-too-big"),
  play: play("join-too-big", async (root, [start, parted, joined], reach) => {
    await reach(start);
    await reach(parted, () => separateWall(root, "d7"));
    // B | D: Join makes them one piece, never a seam moved to another wall (#259).
    await reach(joined, async () => {
      await tapSeam(root, "d6");
      await press(root, "Join");
      await expect(liveOf(root).selection).toBeNull();
    });
  }),
};

export const SeparateThenJoin: StoryObj = {
  name: "Separate, then Join",
  render: draw("separate-then-join"),
  play: play("separate-then-join", async (root, [start, parted, joined], reach) => {
    await reach(start);
    const width = sizeOf(root, "c1", "x");
    // The seam takes its room from both alike: still equal.
    await reach(parted, () => separateWall(root, "d1"), () => sized(root, "x", ["c1", "c2"]));
    await reach(
      joined,
      async () => {
        await tapSeam(root, "d1");
        await press(root, "Join");
        // The pieces print as one: nothing stays selected (#222).
        await expect(liveOf(root).selection).toBeNull();
      },
      () => sized(root, "x", ["c1", "c2"], width),
    );
  }),
};
