// A selected compartment's piece walls drag, pushing or pulling the piece back to back with it.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, planPieces, setSeam, splitCell, type Design } from "../src/core/index.js";
import { dragPieceWall, printedPieceWall } from "../src/app/dragstart.js";
import { testDesign } from "./fixtures.js";
const pieceWallOf = (d: Design, ids: string[], side: { axis: "x" | "y"; high: boolean }) => printedPieceWall(d, generate(d).layout.dividers, ids, side);

beforeAll(async () => {
  await initGeometry();
});

/** c1 | c3 in front parted by the seam d2 at x 150, c2 | c4 behind, the seam d1 between the rows. */
function rows(): Design {
  const d = testDesign("t", { w: 400, d: 250, h: 40 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 150 }]);
  d.layout = setSeam(setSeam(d.layout, "d1", "on"), "d2", "on");
  return d;
}
const rectOf = (d: Design, id: string) => planPieces(layoutOf(d)).find((p) => p.ids.includes(id))!.rect;

describe("a piece wall pushing its neighbour", () => {
  it("finds the piece back to back across the seam", () => {
    const d = rows();
    const p = pieceWallOf(d, ["c1"], { axis: "x", high: true })!;
    expect(p.push!.map((n) => n.ids)).toEqual([["c3"]]);
    expect(p.range.min).toBeLessThan(p.line - 10);
    expect(p.range.max).toBeGreaterThan(p.line + 10);
  });

  for (const delta of [1, 3, 20, -1, -3, -20]) {
    it(`moves both walls ${delta} mm, no gap opening`, () => {
      const d = rows();
      const p = pieceWallOf(d, ["c1"], { axis: "x", high: true })!;
      const next = dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line + delta);
      expect(next).not.toBeNull();
      const n = { ...d, layout: next! };
      const a = rectOf(d, "c1");
      const b = rectOf(n, "c1");
      expect(b.w - a.w).toBeCloseTo(delta, 6);
      const c = rectOf(d, "c3");
      const e = rectOf(n, "c3");
      expect(e.x - c.x).toBeCloseTo(delta, 6);
      expect(e.x + e.w).toBeCloseTo(c.x + c.w, 6);
      expect(layoutOf(n).compartments.some((x) => x.empty)).toBe(false);
    });
  }

  it("clamps where the neighbour would get too narrow", () => {
    const d = rows();
    const p = pieceWallOf(d, ["c1"], { axis: "x", high: true })!;
    const c3 = rectOf(d, "c3");
    expect(p.range.max).toBeLessThan(c3.x + c3.w);
    expect(dragPieceWall(d.layout, innerRegion(d), d.wall, p, c3.x + c3.w - 1)).toBeNull();
  });

  it("a wall on the drawer's side has no neighbour and moves alone", () => {
    const d = rows();
    const p = pieceWallOf(d, ["c1"], { axis: "x", high: false })!;
    expect(p.push).toEqual([]);
  });
});

/** Every divider's id and seam mode as stored: a drag changes neither. */
const kinds = (l: Design["layout"]): Record<string, string> => {
  const out: Record<string, string> = {};
  const walk = (n: Design["layout"]) => {
    if (n.kind === "cell") return;
    for (const dv of n.dividers) out[dv.id] = dv.seam ?? "auto";
    n.children.forEach(walk);
  };
  walk(l);
  return out;
};

describe("a drag never changes a divider's kind", () => {
  /** Two columns parted by the seam d1, each cut front | back by a divider the tile plan cuts (an auto seam). */
  function columns(back: number, front: number): Design {
    const d = testDesign("t", { w: 400, d: 400, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 200 }]);
    d.layout = setSeam(d.layout, "d1", "on");
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: back }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: front }]);
    return d;
  }

  for (const [label, l, r] of [
    ["cuts in line", 200, 200],
    ["cuts not in line", 180, 220],
  ] as const) {
    for (const delta of [20, -20]) {
      it(`${label}: a printed piece moves on its own, ${delta} mm, only the pieces touching it following; no kept divider changes kind`, async () => {
        const { generate } = await import("../src/core/index.js");
        const { printedPieceWall } = await import("../src/app/dragstart.js");
        const d = columns(l, r);
        const laid = layoutOf(d);
        const gen = generate(d).layout.dividers;
        const col = planPieces(laid).find((p) => p.ids.includes("c1"))!;
        // The tile plan cuts the column into two printed pieces: each moves on its own.
        expect(col.ids.length).toBe(2);
        const sorted = laid.compartments.filter((c) => col.ids.includes(c.id)).sort((a, b) => b.y - a.y);
        const [back, front] = [sorted[0], sorted[1]];
        const got = printedPieceWall(d, gen, [back.id], { axis: "x", high: true })!;
        expect(got.ids).toEqual([back.id]);
        const next = dragPieceWall(d.layout, innerRegion(d), d.wall, got, got.line + delta)!;
        expect(next).not.toBeNull();
        const n = { ...d, layout: next };
        expect(rectOf(n, back.id).w - rectOf(d, back.id).w).toBeCloseTo(delta, 6);
        expect(rectOf(n, front.id).w).toBeCloseTo(rectOf(d, front.id).w, 6);
        // Across: the compartments whose span overlaps the back piece's moved with it; the others stayed.
        for (const c of laid.compartments.filter((x) => !col.ids.includes(x.id))) {
          const touches = Math.min(c.y + c.d, back.y + back.d) - Math.max(c.y, back.y) > d.wall;
          // Pulled back, one that would run into the front piece can't follow: it stays, a gap opening.
          const blocked = delta < 0 && Math.min(c.y + c.d, front.y + front.d) - Math.max(c.y, front.y) > d.wall;
          expect(rectOf(n, c.id).w - rectOf(d, c.id).w).toBeCloseTo(touches && !blocked ? -delta : 0, 6);
        }
        // Every divider kept is as it was; those gone were seams (set to Split, or the tile plan's).
        const before = kinds(d.layout);
        const after = kinds(next);
        for (const [id, mode] of Object.entries(after)) expect(mode).toBe(before[id]);
        for (const id of Object.keys(before).filter((x) => !(x in after))) expect(before[id] === "on" || gen.find((v) => v.id === id)!.seam).toBe(true);
      });
    }
  }
});

describe("tan pushing green down (owner's screenshot)", () => {
  /**
   * Front row: green A.1 (a1 behind a2... two compartments) 241 wide | pink B.1. A 10 mm gap.
   * Back row: tan C.1 (tan in front, one more behind) 196 wide | D.1. The rows' cuts don't line up.
   */
  function rows(): Design {
    const d = testDesign("t", { w: 400, d: 480, h: 40 }, { w: 256, d: 256 });
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        {
          kind: "split",
          axis: "x",
          children: [
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "a1" }, { kind: "cell", id: "a2" }], dividers: [{ id: "d10", at: { mm: 117 } }] },
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "b1" }, { kind: "cell", id: "b2" }], dividers: [{ id: "d11", at: { mm: 117 } }] },
          ],
          dividers: [{ id: "d1", at: { mm: 241 }, seam: "on" }],
        },
        { kind: "cell", id: "g1", empty: true },
        {
          kind: "split",
          axis: "x",
          children: [
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c2" }], dividers: [{ id: "d12", at: { mm: 116 } }] },
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "e1" }, { kind: "cell", id: "e2" }], dividers: [{ id: "d13", at: { mm: 116 } }] },
          ],
          dividers: [{ id: "d2", at: { mm: 196 }, seam: "on" }],
        },
      ],
      dividers: [
        { id: "d3", at: { mm: 236 }, seam: "on" },
        { id: "d4", at: { mm: 246 }, seam: "on" },
      ],
    } as Design["layout"];
    return d;
  }
  const cells = (x: Design) => new Map(layoutOf(x).compartments.map((c) => [c.id, c]));

  it("lays out as the screenshot: green wider than tan, a gap between the rows", () => {
    const d = rows();
    expect(layoutOf(d).problems).toEqual([]);
    const c = cells(d);
    expect(c.get("a2")!.w).toBeGreaterThan(c.get("c1")!.w + 40);
    expect(c.get("g1")!.empty).toBe(true);
  });

  it("dragged down, tan's wall closes the gap, then pushes green's top down; green shrinks, B.1 and D.1 stay", async () => {
    const { generate } = await import("../src/core/index.js");
    const { printedPieceWall } = await import("../src/app/dragstart.js");
    const d = rows();
    const tan = planPieces(layoutOf(d)).find((p) => p.ids.includes("c1"))!;
    const got = printedPieceWall(d, generate(d).layout.dividers, tan.ids, { axis: "y", high: false })!;
    expect(got).not.toBeNull();
    const was = cells(d);
    const greenTop = was.get("a2")!.y + was.get("a2")!.d + d.wall / 2;
    // 3 mm short of green: snaps onto it, the gap closed, green untouched.
    const closed = dragPieceWall(d.layout, innerRegion(d), d.wall, got, greenTop + 3)!;
    expect(closed).not.toBeNull();
    let now = cells({ ...d, layout: closed });
    expect(now.get("c1")!.y - d.wall / 2).toBeCloseTo(greenTop, 6);
    expect(now.get("a2")!.d).toBeCloseTo(was.get("a2")!.d, 6);
    // 20 mm past green's top: green's top goes down with it.
    const pushed = dragPieceWall(d.layout, innerRegion(d), d.wall, got, greenTop - 20)!;
    expect(pushed).not.toBeNull();
    now = cells({ ...d, layout: pushed });
    expect(now.get("c1")!.y - d.wall / 2).toBeCloseTo(greenTop - 20, 6);
    expect(now.get("a2")!.d - was.get("a2")!.d).toBeCloseTo(-20, 6);
    expect(now.get("a1")!.d).toBeCloseTo(was.get("a1")!.d, 6);
    // Pink's top stands on green's line, but tan doesn't touch it: it stays (free pieces hold the pinwheel).
    for (const id of ["b1", "b2", "e1", "e2"]) {
      expect(now.get(id)!.y).toBeCloseTo(was.get(id)!.y, 6);
      expect(now.get(id)!.d).toBeCloseTo(was.get(id)!.d, 6);
    }
    // The drag's range reaches past green's top, and stops before green's front compartment gets under 5 mm.
    expect(got.range.min).toBeLessThan(greenTop - 20);
    expect(got.range.min).toBeGreaterThan(was.get("a2")!.y);
    expect(dragPieceWall(d.layout, innerRegion(d), d.wall, got, was.get("a2")!.y + 2)).toBeNull();
  });
});

describe("D.1's bottom wall pulled up (owner's screenshot)", () => {
  /**
   * Front row: A.1 (two compartments) | B.1 (two). Behind it, three columns: C.1 under G.1,
   * D.1 under F.1, E.1 under H.1. C.1, D.1 and E.1 stand back to back with A.1 and B.1.
   */
  function grid(): Design {
    const d = testDesign("t", { w: 400, d: 480, h: 40 }, { w: 256, d: 256 });
    const col = (lo: string, hi: string, id: string, at: number) => ({
      kind: "split" as const,
      axis: "y" as const,
      children: [{ kind: "cell" as const, id: lo }, { kind: "cell" as const, id: hi }],
      dividers: [{ id, at: { mm: at }, seam: "on" as const }],
    });
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        {
          kind: "split",
          axis: "x",
          children: [
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "a1" }, { kind: "cell", id: "a2" }], dividers: [{ id: "d10", at: { mm: 117 } }] },
            { kind: "split", axis: "y", children: [{ kind: "cell", id: "b1" }, { kind: "cell", id: "b2" }], dividers: [{ id: "d11", at: { mm: 117 } }] },
          ],
          dividers: [{ id: "d1", at: { mm: 232 }, seam: "on" }],
        },
        {
          kind: "split",
          axis: "x",
          children: [col("cC", "cG", "d12", 165), col("cD", "cF", "d13", 147), col("cE", "cH", "d14", 166)],
          dividers: [
            { id: "d2", at: { mm: 196 }, seam: "on" },
            { id: "d3", at: { mm: 302 }, seam: "on" },
          ],
        },
      ],
      dividers: [{ id: "d4", at: { mm: 185 }, seam: "on" }],
    } as Design["layout"];
    return d;
  }
  const cells = (x: Design) => new Map(layoutOf(x).compartments.map((c) => [c.id, c]));

  it("moves up, a gap opening above A.1 and B.1, which stay where they are; no divider changes kind", async () => {
    const { generate } = await import("../src/core/index.js");
    const { printedPieceWall } = await import("../src/app/dragstart.js");
    const d = grid();
    expect(layoutOf(d).problems).toEqual([]);
    const got = printedPieceWall(d, generate(d).layout.dividers, ["cD"], { axis: "y", high: false })!;
    expect(got).not.toBeNull();
    // A.1 and B.1 stand back to back with it; they can't follow (C.1 and E.1 are on their line).
    expect(got.push!.length).toBe(2);
    expect(got.range.max).toBeGreaterThan(got.line + 20);
    const next = dragPieceWall(d.layout, innerRegion(d), d.wall, got, got.line + 20)!;
    expect(next).not.toBeNull();
    const was = cells(d);
    const now = cells({ ...d, layout: next });
    expect(now.get("cD")!.d - was.get("cD")!.d).toBeCloseTo(-20, 6);
    for (const id of ["a1", "a2", "b1", "b2", "cC", "cE", "cF", "cG", "cH"]) {
      expect(now.get(id)!.y).toBeCloseTo(was.get(id)!.y, 6);
      expect(now.get(id)!.d).toBeCloseTo(was.get(id)!.d, 6);
    }
    const gap = [...now.values()].find((c) => c.empty)!;
    expect(gap).toBeDefined();
    expect(gap.d).toBeGreaterThan(15);
    const seams = kinds(d.layout);
    const after = kinds(next);
    for (const [id, mode] of Object.entries(after)) if (id in seams) expect(mode).toBe(seams[id]);
  });

  it("pulled up less than a gap's width, it stays where it is", async () => {
    const { generate } = await import("../src/core/index.js");
    const { printedPieceWall } = await import("../src/app/dragstart.js");
    const d = grid();
    const got = printedPieceWall(d, generate(d).layout.dividers, ["cD"], { axis: "y", high: false })!;
    expect(dragPieceWall(d.layout, innerRegion(d), d.wall, got, got.line + 2)).toBe(d.layout);
  });
});

describe("a pushed piece wider than the one pushing it (#215 review)", () => {
  /** 400 × 250: the seam d1 at x 150, the left side split front | back at y 120; c3 the whole right side. */
  function split(): Design {
    const d = testDesign("t", { w: 400, d: 250, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = setSeam(d.layout, "d1", "on");
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
    return d;
  }
  /** Every gap's width across the axis, face to face, and every pair of walls closer than a wall. */
  const gaps = (d: Design) => layoutOf(d).compartments.filter((c) => c.empty).map((c) => c.w);

  for (const delta of [1, 3, 6]) {
    it(`pushing c1's right wall ${delta} mm leaves no gap under 5 mm beside c3, nor walls overlapping`, () => {
      const d = split();
      const front = planPieces(layoutOf(d), new Set(generate(d).layout.dividers.filter((v) => v.seam).map((v) => v.id))).find((p) => p.ids.includes("c1"))!;
      const p = printedPieceWall(d, generate(d).layout.dividers, front.ids, { axis: "x", high: true })!;
      const next = dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line + delta);
      expect(next).not.toBeNull();
      const n = { ...d, layout: next! };
      expect(layoutOf(n).problems).toEqual([]);
      for (const w of gaps(n)) expect(w).toBeGreaterThanOrEqual(5 - 1e-6);
      // Under a gap's width it doesn't move at all.
      if (delta < 5 + d.wall) expect(next).toBe(d.layout);
      // Every built tile is closed: no walls overlapping.
      expect(generate(n).tiles.length).toBeGreaterThan(0);
    });
  }

  it("pushed further, c3 follows and a gap at least 5 mm wide opens beside the back piece", () => {
    const d = split();
    const p = printedPieceWall(d, generate(d).layout.dividers, ["c1"], { axis: "x", high: true })!;
    const n = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line + 20)! };
    const g = gaps(n);
    expect(g.length).toBe(1);
    expect(g[0]).toBeCloseTo(20 - d.wall, 6);
    // Its range stops nowhere in the sliver zone: anything it allows leaves no gap under 5 mm.
    for (const v of [p.line + 2, p.line + 4]) {
      const r = dragPieceWall(d.layout, innerRegion(d), d.wall, p, v);
      expect(r === d.layout || gaps({ ...d, layout: r! }).every((w) => w >= 5 - 1e-6)).toBe(true);
    }
  });
});
