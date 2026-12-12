// Merged compartments (#182): older files store a cell merged into another (`into`). The editor
// no longer merges cells; the layout still lays them out, and opening a file splits them into
// rectangles (#264, #278).
import { describe, expect, it } from "vitest";
import { loadDesign, newDesign, serializeDesign, splitCell, type Design } from "../src/core/index.js";
import { layoutOf } from "../src/core/design.js";
import { storeInto, storeSegmentOffset } from "./fixtures.js";

// Drawer 200×150: inner region x 1.6..196.4, y 1.6..145.4, walls 1.6.
const base = (): Design => newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });

/** A front row (c1) and a back row cut at 100 mm: c2 back left, c3 back right. */
function tee(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 100 }]);
  return d;
}

/** Two columns (d1), each cut front/back at 60 mm, in line: c1 front left, c3 back left, c2 front right, c4 back right. */
function grid(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
  return d;
}

describe("an older file's merged compartments (#182)", () => {
  it("names the merged compartment in problems, never a cell merged into it", () => {
    const d = tee();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 50 }]);
    d.layout = storeInto(d.layout, "c2", "c1");
    // c4|c1 on d1 is c4 against the merged-in cell c2: pushed 200 mm into it.
    d.layout = storeSegmentOffset(d.layout, "d1", ["c4", "c1"], 200);
    const text = layoutOf(d).problems.join("\n");
    expect(text).toMatch(/segment c4\|c1/);
    expect(text).not.toMatch(/\bc2\b/);
  });

  it("reports compartments merged without touching", () => {
    const d = grid();
    d.layout = storeInto(d.layout, "c4", "c1");
    expect(layoutOf(d).problems.join()).toMatch(/c1 is merged with a compartment it doesn't touch/);
  });

  it("opens as one cell where the merged compartment is a rectangle, no cell merged (#278)", () => {
    // tee() with its back row's two cells merged, as an older plugin saved it.
    const d = tee();
    d.layout = storeInto(d.layout, "c3", "c2");
    const was = layoutOf(d).compartments;
    expect(was.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
    const back = loadDesign(serializeDesign(d));
    expect(JSON.stringify(back.layout)).not.toContain('"into"');
    const now = layoutOf(back).compartments;
    expect(now.map((c) => c.id).sort()).toEqual(["c1", "c2"]);
    for (const c of was) {
      const o = now.find((x) => x.id === c.id)!;
      for (const k of ["x", "y", "w", "d"] as const) expect(o[k], `${c.id} ${k}`).toBeCloseTo(c[k], 6);
    }
  });
});
