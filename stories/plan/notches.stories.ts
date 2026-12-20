import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { liveOf } from "./live.js";
import { notchSelected, tapWall } from "./play.js";
import { drawActual, play } from "./story.js";

export default { title: "Plan/9 Finger notches", tags: ["play"] } satisfies Meta;

const draw = (id: string) => drawActual(id, "tap a wall, then Centre under Finger notch");

const LEFT_OUT = "Left out: another divider meets this one where the notch would go.";

const notchesOn = (root: HTMLElement, id: string) => {
  const v = liveOf(root).result.layout.dividers.find((x) => x.id === id);
  if (!v) throw new Error(`no wall ${id}`);
  return { cut: v.notches.length, off: v.notchesOff?.length ?? 0 };
};
const panel = (root: HTMLElement) => root.querySelector(".sc-live .sc-sel")?.textContent ?? "";

export const NotchOffTee: StoryObj = {
  name: "A notch where another wall meets is left out",
  render: draw("notch-off-tee"),
  play: play("notch-off-tee", async (root, [tees, leftSelected, left, rightSelected, right], reach) => {
    await reach(tees);
    await reach(leftSelected, () => tapWall(root, "d1"));
    await reach(
      left,
      () => notchSelected(root),
      async () => {
        await expect(notchesOn(root, "d1"), "left wall").toEqual({ cut: 1, off: 0 });
        await expect(panel(root)).not.toContain(LEFT_OUT);
      },
    );
    await reach(rightSelected, () => tapWall(root, "d2"));
    await reach(
      right,
      () => notchSelected(root),
      async () => {
        await expect(notchesOn(root, "d2"), "right wall").toEqual({ cut: 0, off: 1 });
        await expect(panel(root)).toContain(LEFT_OUT);
      },
    );
  }),
};
