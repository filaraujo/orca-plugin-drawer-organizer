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
import { press, refused, setSeamMode, sized, sizeOf, tapSeam, tapWall, typeField } from "./play.js";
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
  return v.seam;
};

/** After a join behind on the middle seam (#259): no seam between C and D there; the seam in front as it was. */
async function joinedBehind(root: HTMLElement) {
  for (const [a, b] of [["c4", "c7"], ["c5", "c8"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(false);
  for (const [a, b] of [["c1", "c2"], ["c3", "c6"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(true);
}

/** The bar's Separate on the wall selected: the new seam stays selected. */
async function separate(root: HTMLElement) {
  const sel = liveOf(root).selection;
  await press(root, "Separate");
  await expect(liveOf(root).selection).toEqual(sel);
}

/** The bar's Join on the seam selected: the pieces print as one, nothing stays selected (#222). */
async function join(root: HTMLElement) {
  await press(root, "Join");
  await expect(liveOf(root).selection).toBeNull();
}

export const SeamModes: StoryObj = {
  name: "Auto, Split and Joined on one divider",
  render: draw("seam-modes"),
  play: play("seam-modes", async (root, [auto, selected, split, joined], reach) => {
    await reach(auto);
    await reach(selected, () => tapWall(root, "d1"));
    await reach(split, () => separate(root), () => expect(seamOn(root, "d1")).toBe("on"));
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
  name: "A nested divider separates once the divider it ends at does",
  render: draw("seam-nested-enable"),
  play: play("seam-nested-enable", async (root, [start, rowSelected, refusedStep, columnSelected, column, rowAgain, row], reach) => {
    await reach(start);
    await reach(rowSelected, () => tapWall(root, "d2"));
    // The bar's Separate needs a divider across the whole piece: the row divider ends at the column one.
    await reach(refusedStep, () => refused(root, "Separate", "Separate needs a divider across the whole piece."));
    await reach(columnSelected, () => tapWall(root, "d1"));
    await reach(column, () => separate(root), () => expect(seamOn(root, "d1")).toBe("on"));
    // The left column is its own piece now: the row divider crosses all of it.
    await reach(rowAgain, () => tapWall(root, "d2"));
    await reach(row, () => separate(root), () => expect(seamOn(root, "d2")).toBe("on"));
  }),
};

export const SeparateOnlyThatPiece: StoryObj = {
  name: "Separate splits only that piece",
  render: draw("separate-only-that-piece"),
  play: play("separate-only-that-piece", async (root, [start, wall, parted, whole, stretch, joined], reach) => {
    await reach(start);
    await reach(wall, () => tapWall(root, "d5"));
    await reach(parted, () => separate(root));
    // B | E: Join applies to all of it, so a tap selects it whole.
    await reach(whole, () => tapSeam(root, "d5"));
    // The middle seam parts A from B and C in front and D from E behind (#259): a tap behind selects
    // only that stretch, and Join there makes C and D one piece, the seam kept.
    await reach(stretch, () => tapSeam(root, "d1", backStretch));
    await reach(joined, () => join(root), () => joinedBehind(root));
  }),
};

export const JoinAutoStretch: StoryObj = {
  name: "Join on a stretch of an auto seam",
  render: draw("join-auto-stretch"),
  play: play("join-auto-stretch", async (root, [start, stretch, joined], reach) => {
    await reach(start, undefined, () => expect(seamOn(root, "d1")).toBe("auto"));
    // C | D, the middle seam behind (#259): selectable with no Separate first.
    await reach(stretch, () => tapSeam(root, "d1", backStretch));
    await reach(joined, () => join(root), () => joinedBehind(root));
  }),
};

export const JoinAutoSeam: StoryObj = {
  name: "Join on an auto seam",
  render: draw("join-auto-seam"),
  play: play("join-auto-seam", async (root, [start, seam, joined], reach) => {
    await reach(start, undefined, () => expect(seamOn(root, "d6")).toBe("auto"));
    // A | B, the tile plan's (#283): Join straight away, no Make it a seam first.
    await reach(seam, () => tapSeam(root, "d6"));
    await reach(joined, () => join(root), () => expect(seamBetween(root, "c1", "c7")).toBe(false));
  }),
};

export const JoinTooBig: StoryObj = {
  name: "Join where the joined piece is too big for the bed",
  render: draw("join-too-big"),
  play: play("join-too-big", async (root, [start, wall, parted, seam, joined], reach) => {
    await reach(start);
    await reach(wall, () => tapWall(root, "d7"));
    await reach(parted, () => separate(root));
    // B | D: Join makes them one piece, never a seam moved to another wall (#259).
    await reach(seam, () => tapSeam(root, "d6"));
    await reach(joined, () => join(root));
  }),
};

export const SeparateThenJoin: StoryObj = {
  name: "Separate, then Join",
  render: draw("separate-then-join"),
  play: play("separate-then-join", async (root, [start, wall, parted, seam, joined], reach) => {
    await reach(start);
    const width = sizeOf(root, "c1", "x");
    await reach(wall, () => tapWall(root, "d1"));
    // The seam takes its room from both alike: still equal.
    await reach(parted, () => separate(root), () => sized(root, "x", ["c1", "c2"]));
    await reach(seam, () => tapSeam(root, "d1"));
    await reach(joined, () => join(root), () => sized(root, "x", ["c1", "c2"], width));
  }),
};

export const HalfSeamWalls: StoryObj = {
  name: "Half seam walls",
  render: draw("half-seam-walls"),
  play: play("half-seam-walls", async (root, [start, wall, parted, half], reach) => {
    await reach(start);
    await reach(wall, () => tapWall(root, "d1"));
    await reach(parted, () => separate(root), () => sized(root, "x", ["c1", "c2"]));
    const width = sizeOf(root, "c1", "x");
    // Each seam wall is half a wall: each compartment gains what its wall gave up.
    await reach(half, () => typeField(root, (x) => (x.seamWall = "half")), () => sized(root, "x", ["c1", "c2"], width + parted.design.wall / 2));
  }),
};
