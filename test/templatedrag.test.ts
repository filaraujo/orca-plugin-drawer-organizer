// Prototype: every printed piece's walls dragged on the example templates: only the walls that touch move.
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { generate, initGeometry, innerRegion, layoutOf, loadDesign, planPieces, type Design } from "../src/core/index.js";
import { printedPieceWall, pushPieceWall, tileSeamIds } from "../src/app/dragstart.js";

beforeAll(async () => {
  await initGeometry();
});

const load = (name: string) => loadDesign(TEMPLATES.find((x) => x.name === name)!.text);
const printed = (d: Design) => planPieces(layoutOf(d), new Set(tileSeamIds(generate(d).layout.dividers)));
const cells = (d: Design) => new Map(layoutOf(d).compartments.map((c) => [c.id, c]));
const sameRect = (a: { x: number; y: number; w: number; d: number }, b: typeof a) =>
  [a.x - b.x, a.y - b.y, a.w - b.w, a.d - b.d].every((v) => Math.abs(v) < 1e-6);

describe("the cutlery tray (owner's case)", () => {
  it("B.1's right wall, on the drawer's edge, pulled left: only B.1 shrinks, a gap opens; D.1 stays", () => {
    const d = load("Cutlery tray");
    const ps = printed(d);
    expect(ps.length).toBe(4);
    const region = innerRegion(d);
    // B.1: the front piece on the right; D.1: the back piece on the right.
    const right = ps.filter((p) => p.rect.x + p.rect.w > region.x + region.w - 1e-6);
    const [B, D] = right.sort((a, b) => a.rect.y - b.rect.y);
    const gen = generate(d).layout.dividers;
    const got = printedPieceWall(d, gen, B.ids, B.ids, { axis: "x", high: true })!;
    expect(got.piece.ids.sort()).toEqual([...B.ids].sort());
    expect(got.piece.push).toEqual([]);
    const next = pushPieceWall(got.split, region, d.wall, got.piece, got.piece.line - 20)!;
    expect(next).not.toBeNull();
    const n = { ...d, layout: next };
    const [was, now] = [cells(d), cells(n)];
    for (const id of B.ids) expect(now.get(id)!.w - was.get(id)!.w).toBeCloseTo(-20, 6);
    for (const p of ps.filter((p) => p !== B)) for (const id of p.ids) expect(sameRect(now.get(id)!, was.get(id)!)).toBe(true);
    expect([...now.values()].filter((c) => c.empty).length).toBe(1);
  });

  it("B.1's top wall, back to back with D.1, pushes and pulls only D.1's bottom", () => {
    const d = load("Cutlery tray");
    const ps = printed(d);
    const region = innerRegion(d);
    const right = ps.filter((p) => p.rect.x + p.rect.w > region.x + region.w - 1e-6);
    const [B, D] = right.sort((a, b) => a.rect.y - b.rect.y);
    const gen = generate(d).layout.dividers;
    const got = printedPieceWall(d, gen, B.ids, B.ids, { axis: "y", high: true })!;
    expect(got.piece.push!.map((p) => p.ids.sort())).toEqual([[...D.ids].sort()]);
    for (const delta of [15, -15]) {
      const next = pushPieceWall(got.split, region, d.wall, got.piece, got.piece.line + delta)!;
      expect(next).not.toBeNull();
      const [was, now] = [cells(d), cells({ ...d, layout: next })];
      for (const id of B.ids) expect(now.get(id)!.d - was.get(id)!.d).toBeCloseTo(delta, 6);
      // Pushed, D.1's bottom goes up with it; pulled, D.1 (wider than B.1, over A.1 too) can't follow: a gap opens.
      for (const id of D.ids) expect(now.get(id)!.d - was.get(id)!.d).toBeCloseTo(delta > 0 ? -delta : 0, 6);
      for (const p of ps.filter((p) => p !== B && p !== D)) for (const id of p.ids) expect(sameRect(now.get(id)!, was.get(id)!)).toBe(true);
    }
  });
});

describe("every template, every piece's walls dragged", () => {
  for (const t of TEMPLATES) {
    it(`${t.name}: each move lays out, and pieces clear of the wall's span stay put`, () => {
      const d = loadDesign(t.text);
      const ps = printed(d);
      const gen = generate(d).layout.dividers;
      const region = innerRegion(d);
      const was = cells(d);
      let moved = 0;
      for (const p of ps) {
        for (const axis of ["x", "y"] as const) {
          for (const high of [false, true]) {
            const got = printedPieceWall(d, gen, p.ids, p.ids, { axis, high });
            expect(got, `${t.name} ${p.ids} ${axis} ${high}`).not.toBeNull();
            for (const delta of [10, -10]) {
              const next = pushPieceWall(got!.split, region, d.wall, got!.piece, got!.piece.line + delta);
              if (!next) continue;
              const n = { ...d, layout: next };
              expect(layoutOf(n).problems).toEqual([]);
              if (next !== d.layout) moved++;
              const now = cells(n);
              const across = axis === "x" ? "y" : "x";
              const span = (r: typeof p.rect) => (across === "x" ? [r.x, r.x + r.w] : [r.y, r.y + r.d]);
              const [a0, a1] = span(p.rect);
              for (const q of ps) {
                if (q === p) continue;
                const [b0, b1] = span(q.rect);
                if (Math.min(a1, b1) - Math.max(a0, b0) > d.wall) continue;
                for (const id of q.ids) expect(sameRect(now.get(id)!, was.get(id)!), `${t.name}: ${id} moved by ${p.ids} ${axis} ${high} ${delta}`).toBe(true);
              }
            }
          }
        }
      }
      expect(moved).toBeGreaterThan(0);
    });
  }
});

describe("a 3 × 3 grid of pieces (owner's case)", () => {
  it("the middle piece's four walls each push or pull only the neighbour across", async () => {
    const { newDesign, splitCell, equalParts } = await import("../src/core/index.js");
    const d = newDesign("Grid", { w: 500, d: 500, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "y", equalParts(3));
    for (const id of ["c1", "c2", "c3"]) d.layout = splitCell(d.layout, id, "x", equalParts(3));
    const ps = printed(d);
    expect(ps.length).toBe(9);
    const region = innerRegion(d);
    const cx = region.x + region.w / 2;
    const cy = region.y + region.d / 2;
    const E = ps.find((p) => p.rect.x < cx && p.rect.x + p.rect.w > cx && p.rect.y < cy && p.rect.y + p.rect.d > cy)!;
    const gen = generate(d).layout.dividers;
    const was = cells(d);
    for (const axis of ["x", "y"] as const) {
      for (const high of [false, true]) {
        const got = printedPieceWall(d, gen, E.ids, E.ids, { axis, high })!;
        expect(got.piece.push!.length).toBe(1);
        const nb = got.piece.push![0].ids;
        for (const delta of [10, -10]) {
          const next = pushPieceWall(got.split, region, d.wall, got.piece, got.piece.line + delta)!;
          expect(next).not.toBeNull();
          const now = cells({ ...d, layout: next });
          const size = (id: string, m: typeof now) => (axis === "x" ? m.get(id)!.w : m.get(id)!.d);
          for (const id of E.ids) expect(size(id, now) - size(id, was)).toBeCloseTo(high ? delta : -delta, 4);
          for (const id of nb) expect(size(id, now) - size(id, was)).toBeCloseTo(high ? -delta : delta, 4);
          for (const p of ps.filter((p) => p !== E && !sameIds(p.ids, nb))) for (const id of p.ids) expect(sameRect(now.get(id)!, was.get(id)!)).toBe(true);
        }
      }
    }
  });
});
const sameIds = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

describe("the 3 × 3 grid's middle piece, small drags (owner's case)", () => {
  async function grid() {
    const { newDesign, splitCell, equalParts } = await import("../src/core/index.js");
    const d = newDesign("Grid", { w: 500, d: 500, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "y", equalParts(3));
    for (const id of ["c1", "c2", "c3"]) d.layout = splitCell(d.layout, id, "x", equalParts(3));
    return d;
  }
  const middle = (d: Design) => {
    const r = innerRegion(d);
    return printed(d).find((p) => p.rect.x < r.x + r.w / 2 && p.rect.x + p.rect.w > r.x + r.w / 2 && p.rect.y < r.y + r.d / 2 && p.rect.y + p.rect.d > r.y + r.d / 2)!;
  };
  const drag = (d: Design, ids: string[], axis: "x" | "y", high: boolean, delta: number) => {
    const got = printedPieceWall(d, generate(d).layout.dividers, ids, ids, { axis, high })!;
    const next = pushPieceWall(got.split, innerRegion(d), d.wall, got.piece, got.piece.line + delta);
    return next ? { ...d, layout: next } : null;
  };

  it("a wall dragged to within a wall's thickness of a neighbour's in line snaps into line", async () => {
    const d = await grid();
    const E = middle(d);
    const n = drag(d, E.ids, "y", true, 1)!;
    const [was, now] = [cells(d), cells(n)];
    for (const id of E.ids) expect(now.get(id)!.d).toBeCloseTo(was.get(id)!.d, 6);
    const m = drag(d, E.ids, "y", true, 4)!;
    for (const id of E.ids) expect(cells(m).get(id)!.d - was.get(id)!.d).toBeCloseTo(4, 4);
  });

  for (const before of [0, 1]) {
    it(`left and right walls move 3 mm and 20 mm, ${before ? "after its top moved (free pieces)" : "as built"}, the neighbour following`, async () => {
      let d = await grid();
      const E = middle(d);
      if (before) {
        // The owner's state: E.1's top 1 mm above its neighbours' (made before drags snapped walls into line).
        d = drag(d, E.ids, "y", true, 10)!;
        const root = d.layout as Extract<Design["layout"], { kind: "split" }> & { free: { x0: number; y0: number; x1: number; y1: number }[] };
        const k = root.children.findIndex((c) => c.kind === "cell" && E.ids.includes(c.id));
        const above = root.free.findIndex((b) => Math.abs(b.y0 - root.free[k].y1) < 1e-6 && Math.abs(b.x0 - root.free[k].x0) < 1e-6);
        root.free[k] = { ...root.free[k], y1: root.free[k].y1 - 9 };
        root.free[above] = { ...root.free[above], y0: root.free[above].y0 - 9 };
        expect(layoutOf(d).problems).toEqual([]);
      }
      for (const high of [false, true]) {
        for (const delta of [3, -3, 20, -20]) {
          const n = drag(d, E.ids, "x", high, delta)!;
          expect(n, `${high} ${delta}`).not.toBeNull();
          const [was, now] = [cells(d), cells(n)];
          for (const id of E.ids) expect(now.get(id)!.w - was.get(id)!.w, `${high} ${delta}`).toBeCloseTo(high ? delta : -delta, 4);
        }
      }
      // A pull that leaves a sliver thinner than a wall (E.1's top 1 mm off its neighbours') still builds, closed.
      const { readStl } = await import("./stl-reader.js");
      for (const t of generate(drag(d, E.ids, "x", false, 3)!).tiles) expect(readStl(t.stl).closed).toBe(true);
    });
  }
});
