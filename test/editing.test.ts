import { beforeAll, describe, expect, it } from "vitest";
import { addDividerAtSeam, canRemoveDivider, enableSeam, generate, initGeometry, newDesign, splitCell } from "../src/core/index.js";

beforeAll(async () => {
  await initGeometry();
});

// 400 × 300 drawer on a large bed: one tile unless seams are asked for.
// d1 splits front | back; d2 splits the front half left | right.
function nested() {
  const d = newDesign("t", { w: 400, d: 300, h: 50 }, { w: 500, d: 500 });
  d.layout = splitCell(d.layout, "c1", "y", [{ ratio: 0.5 }]);
  d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]);
  return d;
}

describe("enableSeam", () => {
  it("turns on a nested divider's seam together with the parent divider it ends at", () => {
    const d = nested();
    d.layout = enableSeam(d.layout, "d2");
    const r = generate(d);
    expect(r.warnings).toEqual([]);
    expect(r.seams.map((s) => s.dividerId).sort()).toEqual(["d1", "d2"]);
    expect(r.tiles).toHaveLength(3);
  });

  it("needs no parent for a top-level divider", () => {
    const d = nested();
    d.layout = enableSeam(d.layout, "d1");
    expect(generate(d).seams.map((s) => s.dividerId)).toEqual(["d1"]);
  });
});

describe("addDividerAtSeam", () => {
  it("puts a divider where a forced floor seam ran, so the seam follows it", () => {
    // 400 mm wide, one compartment, 250 mm bed: the floor is forced to split.
    const d = newDesign("t", { w: 400, d: 200, h: 50 }, { w: 250, d: 250 });
    const before = generate(d);
    const w = before.warnings.find((x) => x.kind === "oversizeCompartment");
    if (w?.kind !== "oversizeCompartment") throw new Error("expected a forced seam");
    d.layout = addDividerAtSeam(d, w.compartmentId, w.axis, w.forcedSeamPosition);
    const after = generate(d);
    expect(after.warnings).toEqual([]);
    expect(after.seams).toHaveLength(1);
    expect(after.seams[0].kind).toBe("divider");
    expect(after.seams[0].position).toBeCloseTo(w.forcedSeamPosition, 6);
  });
});

describe("canRemoveDivider", () => {
  it("is true when both sides are single compartments", () => {
    expect(canRemoveDivider(nested().layout, "d2")).toBe(true);
  });

  it("is false when a side is split further", () => {
    expect(canRemoveDivider(nested().layout, "d1")).toBe(false);
  });

  it("is false for an unknown divider", () => {
    expect(canRemoveDivider(nested().layout, "d9")).toBe(false);
  });
});
