// The Hard cases rung (#237): one story per scenario, two plans, as the other
// interactive rungs' (story.ts). Actual is a live plan: it starts from the
// scenario's first step and reacts as the editor does (a tap, the action bar).
// The story's `play`, which Storybook runs as it opens and
// `npm run test:stories` runs headless, taps its way through the steps,
// checking each, so Actual ends where Expected (the last step) is; Start over
// takes it back to step 1 to try by hand. Storybook reads each story's name from
// the source, so it is written out here.
import type { Meta, StoryObj } from "@storybook/html-vite";
import { press, sized, tapCell } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/6 Hard cases", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a compartment, then Split");

export const BedSmaller: StoryObj = {
  name: "A bed smaller than the drawer",
  render: draw("bed-smaller"),
  play: play("bed-smaller", async (root, [empty, selected, split], reach) => {
    // Floor seams both ways, four tiles; split, the cut across the width on the divider, the one across the depth still dashed.
    await reach(empty);
    await reach(selected, () => tapCell(root, "c1"));
    await reach(split, () => press(root, "Split into columns"), () => sized(root, "x", ["c1", "c2"]));
  }),
};
