// No compartment may be an L (#264): opening a file saved before schema v3 splits
// each compartment that isn't a rectangle (notched by a stepped wall, or merged into
// an L) into rectangles. No wall moves; nothing else changes.
import { describe, expect, it } from "vitest";
import {
  equalParts,
  layoutOf,
  loadDesign,
  mergeCells,
  serializeDesign,
  setSegmentOffset,
  splitCell,
  type Design,
  type Rect,
} from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";

/** Design `d` saved by a plugin of schema `v`, then opened in this one. */
const reopened = (d: Design, v: number) => loadDesign(serializeDesign({ ...d, schemaVersion: v } as Design));

const boxes = (d: Design) =>
  Object.fromEntries(layoutOf(d).compartments.map((c) => [c.id, [c.x, c.y, c.w, c.d].map((n) => Math.round(n * 100) / 100)]));
const shaped = (d: Design) => layoutOf(d).compartments.filter((c) => c.parts).map((c) => c.id);

const footprint = (v: Rect & { pieces?: Rect[] }): Rect[] => v.pieces ?? [v];
const inside = (a: Rect, b: Rect) => a.x >= b.x - 1e-6 && a.y >= b.y - 1e-6 && a.x + a.w <= b.x + b.w + 1e-6 && a.y + a.d <= b.y + b.d + 1e-6;
/** Each wall of `before`, as built, still stands where it did in `after`. */
function wallsStand(before: Design, after: Design) {
  const now = layoutOf(after).dividers;
  for (const v of layoutOf(before).dividers) {
    const w = now.find((x) => x.id === v.id);
    for (const r of footprint(v)) expect(!!w && footprint(w).some((q) => inside(r, q)), `${v.id} moved`).toBe(true);
  }
}

// The #146 prototype's layout (as in notched.test): inner region 400 × 300 from (2, 2), d1
// left-right at y 152..154; in front of it c1 | c3 | c4 | c5 (walls at x 110, 200, 288),
// behind it c2 | c6 (wall d5 at x 200). c4's back wall moved 40 mm back notches c6.
function stepped(): Design {
  const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: 500, d: 500 });
  d.wall = 2;
  let l = splitCell(d.layout, "c1", "y", [{ mm: 150 }]);
  l = splitCell(l, "c1", "x", [{ mm: 108 }, { mm: 196 }, { mm: 282 }]);
  l = splitCell(l, "c2", "x", [{ mm: 198 }]);
  d.layout = setSegmentOffset(l, "d1", ["c4", "c6"], 40);
  return d;
}

// A 2 × 2, 240 × 180: c1 front left, c3 front right, c2 back left, c4 back right; c1, c3
// and c4 merged into an L round c2.
function mergedL(): Design {
  const d = plainDesign("t", { w: 240, d: 180, h: 50 }, { w: 256, d: 256 });
  let l = splitCell(d.layout, "c1", "y", equalParts(2));
  l = splitCell(l, "c1", "x", equalParts(2));
  l = splitCell(l, "c2", "x", equalParts(2));
  d.layout = mergeCells(l, ["c1", "c3", "c4"], d.wall);
  return d;
}

describe("opening a v2 file", () => {
  it("splits a stepped wall's notched compartment at the jog, in line with the wall meeting it", () => {
    const before = stepped();
    expect(shaped(before)).toEqual(["c6"]);
    const after = reopened(before, 2);
    expect(shaped(after)).toEqual([]);
    expect(layoutOf(after).problems).toEqual([]);
    wallsStand(before, after);
    // c6 behind c4 (moved 40 back), the new c7 behind c5; the new wall d6 in line with c4 | c5's at x 288.
    const b = boxes(after);
    expect(b.c6).toEqual([202, 194, 86, 108]);
    expect(b.c7).toEqual([290, 154, 112, 148]);
    const d6 = layoutOf(after).dividers.find((v) => v.id === "d6")!;
    const d4 = layoutOf(after).dividers.find((v) => v.id === "d4")!;
    expect(d6.x).toBeCloseTo(d4.x, 6);
    // Every other compartment as it was.
    const was = boxes(before);
    for (const id of ["c1", "c2", "c3", "c4", "c5"]) expect(b[id], id).toEqual(was[id]);
  });

  it("splits a merged L into its rectangles, the wall between them standing again", () => {
    const before = mergedL();
    expect(shaped(before)).toEqual(["c1"]);
    const after = reopened(before, 2);
    expect(shaped(after)).toEqual([]);
    expect(layoutOf(after).problems).toEqual([]);
    wallsStand(before, after);
    // The front row (c1, keeping its id), and back right on its own; back left as it was.
    const b = boxes(after);
    expect(Object.keys(b).sort()).toEqual(["c1", "c2", "c4"]);
    expect(b.c1).toEqual([1.6, 1.6, 234.8, 86.1]);
    expect(b.c4).toEqual([119.8, 89.3, 116.6, 86.1]);
    expect(b.c2).toEqual(boxes(before).c2);
    // The row wall whole again.
    expect(layoutOf(after).dividers.find((v) => v.id === "d1")?.pieces).toBeUndefined();
  });

  it("splits a v1 file's too, and leaves a file of rectangles as it was", () => {
    expect(shaped(reopened(mergedL(), 1))).toEqual([]);
    const plain = plainDesign("t", { w: 240, d: 180, h: 50 }, { w: 256, d: 256 });
    plain.layout = splitCell(plain.layout, "c1", "x", equalParts(3));
    expect(reopened(plain, 2).layout).toEqual(plain.layout);
  });

  it("leaves a v3 file as it was", () => {
    for (const d of [stepped(), mergedL()]) expect(reopened(d, 3).layout).toEqual(d.layout);
  });

  it("opens to the same design the second time", () => {
    for (const d of [stepped(), mergedL()]) {
      const once = reopened(d, 2);
      expect(loadDesign(serializeDesign(once))).toEqual(once);
    }
  });
});
