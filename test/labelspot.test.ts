// A compartment's size label clear of floor seams through it (#244).
import { describe, expect, it } from "vitest";
import { labelHalf, labelSpot } from "../src/app/labelspot.js";
import { sizeLabelAt } from "../src/app/plan.js";

const part = { x: 0, y: 0, w: 240, d: 180 };
const half = { w: 30, d: 8 };

describe("labelSpot", () => {
  it("is the middle with no seam through the compartment", () => {
    expect(labelSpot(part, [], half)).toEqual({ x: 120, y: 90 });
  });

  it("moves just off seams through the middle, both ways", () => {
    const seams = [
      { axis: "x" as const, position: 120, span: [0, 180] as [number, number] },
      { axis: "y" as const, position: 90, span: [0, 240] as [number, number] },
    ];
    expect(labelSpot(part, seams, half)).toEqual({ x: 90, y: 82 });
  });

  it("stays put when the seam is already clear of the label", () => {
    expect(labelSpot(part, [{ axis: "x", position: 160, span: [0, 180] }], half)).toEqual({ x: 120, y: 90 });
  });

  it("moves to the side with room", () => {
    expect(labelSpot({ x: 0, y: 0, w: 100, d: 50 }, [{ axis: "x", position: 40, span: [0, 50] }], half)).toEqual({ x: 70, y: 25 });
  });

  it("ignores seams outside the compartment or past its span", () => {
    const seams = [
      { axis: "x" as const, position: 300, span: [0, 180] as [number, number] },
      { axis: "x" as const, position: 120, span: [200, 400] as [number, number] },
    ];
    expect(labelSpot(part, seams, half)).toEqual({ x: 120, y: 90 });
  });

  it("keeps the middle when no spot clears", () => {
    expect(labelSpot({ x: 0, y: 0, w: 70, d: 50 }, [{ axis: "x", position: 35, span: [0, 50] }], half)).toEqual({ x: 35, y: 25 });
  });

  it("sizes the label by its text and the scale", () => {
    expect(labelHalf("116 × 176", 2)).toEqual({ w: (9 * 3.3 + 4) / 2, d: 5 });
  });
});

describe("labelSpot at a small plan scale", () => {
  // A narrow plan (#244 review): at 0.3 px/mm a 116 × 176 label is about 112 mm wide, too wide
  // to clear a seam through the middle of a 116 mm compartment, so it stays in the middle.
  it("keeps the middle when the label is too wide to clear the seam", () => {
    const part = { x: 0, y: 0, w: 116, d: 176 };
    const seams = [{ axis: "x" as const, position: 58, span: [0, 176] as [number, number] }];
    expect(labelSpot(part, seams, labelHalf("116 × 176", 0.3))).toEqual({ x: 58, y: 88 });
  });

  it("clears the same seam at the stories' scale", () => {
    const part = { x: 0, y: 0, w: 116, d: 176 };
    const seams = [{ axis: "x" as const, position: 58, span: [0, 176] as [number, number] }];
    expect(labelSpot(part, seams, labelHalf("116 × 176", 1.2)).x).not.toBe(58);
  });
});

describe("sizeLabelAt", () => {
  const c = { id: "c1", x: 0, y: 0, w: 240, d: 180 };
  const seam = { axis: "x" as const, position: 120, span: [0, 180] as [number, number] };
  const away = (input: Parameters<typeof sizeLabelAt>[1]) => {
    const { text, at } = sizeLabelAt(c, input, 1.2);
    return Math.abs(at.x - seam.position) >= labelHalf(text, 1.2).w - 1e-9;
  };

  it("keeps off a forced floor seam", () => {
    expect(away({ segments: [], forcedSeams: [seam] })).toBe(true);
  });

  // A stepped seam's stretch through a floor (#242) is dashed like a forced seam: the label keeps off it too.
  it("keeps off a stepped seam's floor seam", () => {
    expect(away({ segments: [], forcedSeams: [], floorSeams: [seam] })).toBe(true);
  });
});
