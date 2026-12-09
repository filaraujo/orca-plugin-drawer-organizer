// Prototype: free pieces (schema v3), pieces placed by boxes, walls and gaps following from them.
import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, innerRegion, layoutOf, newDesign, planPieces, type Design } from "../src/core/index.js";

beforeAll(async () => {
  await initGeometry();
});

/** A pinwheel round a gap: A front-left, B front-right, C back-left over A, D back-right over B. */
export function pinwheel(): Design {
  const d = newDesign("p", { w: 300, d: 380, h: 40 }, { w: 256, d: 256 });
  const r = innerRegion(d);
  const [X0, Y0, X1, Y1] = [r.x, r.y, r.x + r.w, r.y + r.d];
  d.layout = {
    kind: "split",
    axis: "x",
    children: [
      { kind: "cell", id: "cA" },
      { kind: "cell", id: "cB" },
      { kind: "cell", id: "cC" },
      { kind: "cell", id: "cD" },
    ],
    dividers: [],
    free: [
      { x0: X0, y0: Y0, x1: X0 + 120, y1: Y0 + 210 },
      { x0: X0 + 120, y0: Y0, x1: X1, y1: Y0 + 190 },
      { x0: X0, y0: Y0 + 210, x1: X0 + 206, y1: Y1 },
      { x0: X0 + 206, y0: Y0 + 190, x1: X1, y1: Y1 },
    ],
  };
  return d;
}

describe("free pieces", () => {
  it("lay out a pinwheel no tree of splits can hold: four pieces, one gap in the middle, walls between", () => {
    const d = pinwheel();
    const laid = layoutOf(d);
    expect(laid.problems).toEqual([]);
    expect(laid.compartments.filter((c) => !c.empty).map((c) => c.id).sort()).toEqual(["cA", "cB", "cC", "cD"]);
    const gaps = laid.compartments.filter((c) => c.empty);
    expect(gaps.length).toBe(1);
    expect(gaps[0].w).toBeCloseTo(86 - d.wall, 6);
    expect(gaps[0].d).toBeCloseTo(20 - d.wall, 6);
    // Each piece its own: every wall between them is a seam.
    expect(planPieces(laid).length).toBe(4);
    expect(laid.dividers.every((v) => v.seamMode === "on")).toBe(true);
    expect(laid.segments.length).toBeGreaterThan(0);
  });
});

describe("free pieces built", () => {
  it("generate a pinwheel: one tile per piece, nothing in the gap", async () => {
    const { generate } = await import("../src/core/index.js");
    const d = pinwheel();
    d.bed = { w: 400, d: 400 };
    const r = generate(d);
    expect(r.layout.compartments.filter((c) => !c.empty).length).toBe(4);
    expect(r.tiles.length).toBe(4);
    for (const t of r.tiles) expect(t.fits).toBe(true);
    // Closed meshes, each standing on its piece's floor, no tile over the gap.
    const { readStl } = await import("./stl-reader.js");
    const { tileProblems } = await import("./tile-check.js");
    expect(tileProblems(d)).toEqual([]);
    const gap = r.layout.gaps[0];
    for (const t of r.tiles) {
      const f = t.footprint;
      expect(f.x < gap.x + gap.w - 1e-6 && f.x + f.w > gap.x + 1e-6 && f.y < gap.y + gap.d - 1e-6 && f.y + f.d > gap.y + 1e-6).toBe(false);
      const stl = readStl(t.stl);
      expect(stl.volume).toBeGreaterThan(1000);
    }
  });
});

describe("pushing A.1 up (owner's case)", () => {
  /** Front: A.1 | B.1 parted at 119 mm; back: C.1 | D.1 parted at 206 mm; every wall between them a seam. */
  function rows(): Design {
    const d = newDesign("o", { w: 300, d: 380, h: 40 }, { w: 256, d: 256 });
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cA" }, { kind: "cell", id: "cB" }], dividers: [{ id: "d2", at: { mm: 119 }, seam: "on" }] },
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cC" }, { kind: "cell", id: "cD" }], dividers: [{ id: "d3", at: { mm: 206 }, seam: "on" }] },
      ],
      dividers: [{ id: "d1", at: { mm: 185 }, seam: "on" }],
    };
    return d;
  }
  const cells = (x: Design) => new Map(layoutOf(x).compartments.map((c) => [c.id, c]));

  it("moves C.1's bottom up with it, not D.1's; B.1 stays, a gap opening over it", async () => {
    const { generate } = await import("../src/core/index.js");
    const { printedPieceWall, pushPieceWall } = await import("../src/app/dragstart.js");
    const d = rows();
    const got = printedPieceWall(d, generate(d).layout.dividers, ["cA"], ["cA"], { axis: "y", high: true })!;
    expect(got).not.toBeNull();
    const next = pushPieceWall(got.split, innerRegion(d), d.wall, got.piece, got.piece.line + 20)!;
    expect(next).not.toBeNull();
    const n = { ...d, layout: next };
    expect(layoutOf(n).problems).toEqual([]);
    const [was, now] = [cells(d), cells(n)];
    expect(now.get("cA")!.d - was.get("cA")!.d).toBeCloseTo(20, 6);
    expect(now.get("cC")!.d - was.get("cC")!.d).toBeCloseTo(-20, 6);
    expect(now.get("cC")!.y - was.get("cC")!.y).toBeCloseTo(20, 6);
    for (const id of ["cB", "cD"]) {
      expect(now.get(id)!.y).toBeCloseTo(was.get(id)!.y, 6);
      expect(now.get(id)!.d).toBeCloseTo(was.get(id)!.d, 6);
    }
    const gaps = [...now.values()].filter((c) => c.empty);
    expect(gaps.length).toBe(1);
    // It builds: four tiles, closed.
    const { tileProblems } = await import("./tile-check.js");
    expect(tileProblems({ ...n, bed: { w: 400, d: 400 } })).toEqual([]);
    // The range reaches on until C.1 would get under 5 mm.
    expect(got.piece.range.max).toBeGreaterThan(got.piece.line + 100);
  });
});

describe("free pieces edited and saved", () => {
  it("split a compartment inside a piece, fill a gap, and save and load as schema v3", async () => {
    const { splitCell, fillFreeGap, loadDesign, serializeDesign, generate } = await import("../src/core/index.js");
    const d = pinwheel();
    d.layout = splitCell(d.layout, "cC", "y", [{ mm: 60 }]);
    let laid = layoutOf(d);
    expect(laid.problems).toEqual([]);
    expect(laid.compartments.filter((c) => !c.empty).length).toBe(5);
    // The divider inside C.1 is a plain one: C.1 is still one piece.
    expect(planPieces(laid).length).toBe(4);
    const filled = fillFreeGap(d.layout, innerRegion(d), "g1")!;
    expect(filled).not.toBeNull();
    const f = { ...d, layout: filled };
    laid = layoutOf(f);
    expect(laid.problems).toEqual([]);
    expect(laid.compartments.some((c) => c.empty)).toBe(false);
    expect(planPieces(laid).length).toBe(5);
    const again = loadDesign(serializeDesign(f));
    expect(again.schemaVersion).toBe(3);
    expect(again).toEqual(f);
    expect(generate({ ...f, bed: { w: 400, d: 400 } }).tiles.length).toBe(5);
  });
});

describe("a second drag on free pieces", () => {
  it("B.1's top pushed up into the gap pushes D.1's bottom (back to back), C.1 stays", async () => {
    const { generate, newDesign } = await import("../src/core/index.js");
    const { printedPieceWall, pushPieceWall } = await import("../src/app/dragstart.js");
    const d = newDesign("o", { w: 300, d: 380, h: 40 }, { w: 256, d: 256 });
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cA" }, { kind: "cell", id: "cB" }], dividers: [{ id: "d2", at: { mm: 119 }, seam: "on" }] },
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cC" }, { kind: "cell", id: "cD" }], dividers: [{ id: "d3", at: { mm: 206 }, seam: "on" }] },
      ],
      dividers: [{ id: "d1", at: { mm: 185 }, seam: "on" }],
    };
    const a = printedPieceWall(d, generate(d).layout.dividers, ["cA"], ["cA"], { axis: "y", high: true })!;
    const once = { ...d, layout: pushPieceWall(a.split, innerRegion(d), d.wall, a.piece, a.piece.line + 20)! };
    const b = printedPieceWall(once, generate(once).layout.dividers, ["cB"], ["cB"], { axis: "y", high: true })!;
    expect(b.piece.push!.map((p) => p.ids)).toEqual([["cD"]]);
    const twice = { ...once, layout: pushPieceWall(b.split, innerRegion(d), d.wall, b.piece, b.piece.line + 10)! };
    const cells = (x: typeof d) => new Map(layoutOf(x).compartments.map((c) => [c.id, c]));
    const [was, now] = [cells(once), cells(twice)];
    expect(layoutOf(twice).problems).toEqual([]);
    expect(now.get("cB")!.d - was.get("cB")!.d).toBeCloseTo(10, 6);
    expect(now.get("cD")!.d - was.get("cD")!.d).toBeCloseTo(-10, 6);
    for (const id of ["cA", "cC"]) expect(now.get(id)!.d).toBeCloseTo(was.get(id)!.d, 6);
  });
});
