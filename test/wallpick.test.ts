import { describe, expect, it } from "vitest";
import type { GeneratedDivider } from "../src/core/index.js";
import { DRAG_MM, INLINE_SNAP_MM, dividerFootprint, inlineSnap, wallFootprint } from "../src/app/wallpick.js";

describe("dragging snaps to a wall in line (#180)", () => {
  it("within 4 mm: exactly onto it", () => {
    expect(INLINE_SNAP_MM).toBe(4);
    expect(inlineSnap(100, 17.2, [120, 60])).toEqual({ delta: 20, snapped: true });
    expect(inlineSnap(100, -37, [120, 60])).toEqual({ delta: -40, snapped: true });
  });

  it("further than that, as dragged", () => {
    expect(inlineSnap(100, 15.9, [120])).toEqual({ delta: 15.9, snapped: false });
    expect(inlineSnap(100, 5, [])).toEqual({ delta: 5, snapped: false });
  });

  it("the nearer of two", () => {
    expect(inlineSnap(0, 10, [7, 12])).toEqual({ delta: 12, snapped: true });
  });

  it("a press moves nothing until it has travelled 2.5 mm", () => {
    expect(DRAG_MM).toBe(2.5);
  });
});

describe("a wall's footprint in 3D, as the plan marks it (#177, #180)", () => {
  const wall = 1.6;
  const gap = 0.4;
  const divider = (seam: boolean, pieces?: GeneratedDivider["pieces"]) =>
    ({ id: "d1", axis: "x", x: 99.2, y: 0, w: 1.6, d: 200, u: 99.2, free: 300, seamMode: "auto", seam, pieces }) as unknown as GeneratedDivider;

  it("an inner wall: its box", () => {
    expect(dividerFootprint(divider(false), wall, gap)).toEqual([{ ...divider(false) }]);
  });

  it("a seam: both its walls back to back, across the gap", () => {
    const [r] = dividerFootprint(divider(true), wall, gap);
    expect(r.x).toBeCloseTo(100 - 0.2 - 1.6);
    expect(r.w).toBeCloseTo(2 * (0.2 + 1.6));
    expect([r.y, r.d]).toEqual([0, 200]);
  });

  it("a stepped seam: its pieces on the seam widened, a moved one and the jogs as they stand", () => {
    const onSeam = { x: 99.2, y: 0, w: 1.6, d: 100 };
    const jog = { x: 99.2, y: 99.2, w: 21.6, d: 1.6 };
    const moved = { x: 119.2, y: 100, w: 1.6, d: 100 };
    const out = dividerFootprint(divider(true, [onSeam, jog, moved]), wall, gap);
    expect(out[0].w).toBeCloseTo(3.6);
    expect(out.slice(1)).toEqual([jog, moved]);
  });

  it("left-to-right walls widen front to back", () => {
    const [r] = wallFootprint([{ x: 0, y: 49.2, w: 80, d: 1.6 }], "y", 50, wall, gap);
    expect(r.y).toBeCloseTo(48.2);
    expect(r.d).toBeCloseTo(3.6);
  });
});
