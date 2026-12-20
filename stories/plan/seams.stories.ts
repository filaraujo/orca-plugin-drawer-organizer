import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { layoutOf } from "../../src/core/index.js";
import { liveOf } from "./live.js";
import { press, refused, sized, sizeOf, tapSeam, tapWall, typeField } from "./play.js";
import { backStretch, frontStretch } from "../../test/scenarios/seams.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/3 Seams", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a wall or a seam, then Separate or Join");

const seamOn = (root: HTMLElement, id: string) => {
  const v = liveOf(root).result.layout.dividers.find((x) => x.id === id);
  return v?.seam ? v.seamMode : undefined;
};

const seamBetween = (root: HTMLElement, low: string, high: string) => {
  const { design, result } = liveOf(root);
  const seg = layoutOf(design).segments.find((x) => x.cells[0] === low && x.cells[1] === high);
  const v = result.layout.dividers.find((x) => x.id === seg?.dividerId);
  if (!v) throw new Error(`no wall ${low}|${high}`);
  return v.seam;
};

async function joinedBehind(root: HTMLElement) {
  for (const [a, b] of [["c4", "c7"], ["c5", "c8"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(false);
  for (const [a, b] of [["c1", "c2"], ["c3", "c6"]]) await expect(seamBetween(root, a, b), `${a}|${b}`).toBe(true);
}

async function separate(root: HTMLElement) {
  const sel = liveOf(root).selection;
  await press(root, "Separate");
  await expect(liveOf(root).selection).toEqual(sel);
}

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
    await reach(joined, () => join(root), () => expect(seamOn(root, "d1")).toBeUndefined());
  }),
};

export const SeamJoinedTooBig: StoryObj = {
  name: "Joined on a tray too wide for the bed",
  render: draw("seam-joined-too-big"),
  play: play("seam-joined-too-big", async (root, [auto, joined], reach) => {
    await reach(auto, undefined, async () => {
      await expect(seamOn(root, "d1")).toBe("auto");
      await expect(liveOf(root).result.tiles).toHaveLength(2);
    });
    await reach(
      joined,
      async () => {
        await tapSeam(root, "d1");
        await join(root);
      },
      () => expect(seamOn(root, "d1")).toBeUndefined(),
    );
  }),
};

export const SeamNestedEnable: StoryObj = {
  name: "A nested divider separates once the divider it ends at does",
  render: draw("seam-nested-enable"),
  play: play("seam-nested-enable", async (root, [start, rowSelected, refusedStep, columnSelected, column, rowAgain, row], reach) => {
    await reach(start);
    await reach(rowSelected, () => tapWall(root, "d2"));
    await reach(refusedStep, () => refused(root, "Separate", "Separate needs a divider across the whole piece."));
    await reach(columnSelected, () => tapWall(root, "d1"));
    await reach(column, () => separate(root), () => expect(seamOn(root, "d1")).toBe("on"));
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
    await reach(whole, () => tapSeam(root, "d5"));
    await reach(stretch, () => tapSeam(root, "d1", backStretch));
    await reach(joined, () => join(root), () => joinedBehind(root));
  }),
};

export const JoinAutoStretch: StoryObj = {
  name: "Join on a stretch of an auto seam",
  render: draw("join-auto-stretch"),
  play: play("join-auto-stretch", async (root, [start, stretch, joined], reach) => {
    await reach(start, undefined, () => expect(seamOn(root, "d1")).toBe("auto"));
    await reach(stretch, () => tapSeam(root, "d1", backStretch));
    await reach(joined, () => join(root), () => joinedBehind(root));
  }),
};

export const JoinStretchFree: StoryObj = {
  name: "Join on a stretch after a wall push",
  render: draw("join-stretch-free"),
  play: play("join-stretch-free", async (root, [start, stretch, joined], reach) => {
    await reach(start, undefined, () => expect(seamBetween(root, "c1", "c2")).toBe(true));
    await reach(stretch, () => tapSeam(root, "d1", frontStretch));
    await reach(joined, () => join(root), async () => {
      await expect(seamBetween(root, "c1", "c2")).toBe(false);
      await expect(seamBetween(root, "c4", "c5")).toBe(true);
    });
  }),
};

export const JoinAutoSeam: StoryObj = {
  name: "Join on an auto seam",
  render: draw("join-auto-seam"),
  play: play("join-auto-seam", async (root, [start, seam, joined], reach) => {
    await reach(start, undefined, () => expect(seamOn(root, "d6")).toBe("auto"));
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
    await reach(half, () => typeField(root, (x) => (x.seamWall = "half")), () => sized(root, "x", ["c1", "c2"], width + parted.design.wall / 2));
  }),
};
