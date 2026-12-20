import type { Meta, StoryObj } from "@storybook/react-vite";
import { THICK_WALL } from "../../test/scenarios/hard.js";
import { press, sized, tapCell, typeField } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/6 Hard cases", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a compartment, then Split");

export const BedSmaller: StoryObj = {
  name: "A bed smaller than the drawer",
  render: draw("bed-smaller"),
  play: play("bed-smaller", async (root, [empty, selected, split], reach) => {
    await reach(empty);
    await reach(selected, () => tapCell(root, "c1"));
    await reach(split, () => press(root, "Split into columns"), () => sized(root, "x", ["c1", "c2"]));
  }),
};

export const WallEmptied: StoryObj = {
  name: "The Wall emptied and typed again",
  render: drawActual("wall-emptied", "the play types into the Design tab's Wall"),
  play: play("wall-emptied", async (root, [start, same, thicker], reach) => {
    const wall = start.design.wall;
    await reach(start);
    await reach(same, async () => {
      await typeField(root, (x) => (x.wall = NaN), false);
      await typeField(root, (x) => (x.wall = wall));
    });
    await reach(thicker, async () => {
      await typeField(root, (x) => (x.wall = NaN), false);
      await typeField(root, (x) => (x.wall = THICK_WALL));
    });
  }),
};
