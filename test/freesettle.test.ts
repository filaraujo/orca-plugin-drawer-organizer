// Free pieces (#214) kept whole across edits: a seam keeps its height and notch, walls and gaps keep
// their ids, tiles keep `r<row>c<col>` ids, an auto seam's pieces join again when they line up,
// Fill, Grow, Join and Separate work on a free root, a drawer resize refits it, and files round-trip.
import { beforeAll, describe, expect, it } from "vitest";
import {
  generate,
  initGeometry,
  innerRegion,
  isFree,
  joinFreeWall,
  layoutOf,
  loadDesign,
  newDesign,
  refitDesign,
  refitFree,
  separateAt,
  serializeDesign,
  setDividerHeight,
  setNotch,
  setSeam,
  settleLayout,
  splitCell,
  fillFreeGap,
  freeGrowOptions,
  growFreePiece,
  validateDesign,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { freeParts, maxLayoutId } from "../src/core/layout.js";
import { createDesignRefit } from "../src/app/designform.js";
import { readStl } from "./stl-reader.js";
import { dragPieceWall, printedPieceWall, sizedWallDelta, sizedWallLine } from "../src/app/dragstart.js";

beforeAll(async () => {
  await initGeometry();
});

/** Front: cA | cB parted by the seam d2; back: cC | cD by the seam d3; the seam d1 between the rows, 20 mm high with a notch. */
function rows(): Design {
  const d = newDesign("o", { w: 300, d: 380, h: 40 }, { w: 256, d: 256 });
  d.layout = {
    kind: "split",
    axis: "y",
    children: [
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "cA" }, { kind: "cell", id: "cB" }], dividers: [{ id: "d2", at: { mm: 119 }, seam: "on" }] },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "cC" }, { kind: "cell", id: "cD" }], dividers: [{ id: "d3", at: { mm: 206 }, seam: "on" }] },
    ],
    dividers: [{ id: "d1", at: { mm: 185 }, seam: "on", height: 20, notch: { width: 30 } }],
  };
  return d;
}
/** A piece's wall dragged by `delta` mm, as its grip drags it. */
const drag = (d: Design, ids: string[], axis: "x" | "y", high: boolean, delta: number): Design => {
  const p = printedPieceWall(d, generate(d).layout.dividers, ids, { axis, high })!;
  const next = dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line + delta);
  expect(next, `${ids} ${axis} ${high} ${delta}`).not.toBeNull();
  return { ...d, layout: next! };
};
const cells = (d: Design) => new Map(layoutOf(d).compartments.map((c) => [c.id, c]));
const walls = (d: Design) => layoutOf(d).dividers;
/** The wall between two compartments. */
const between = (d: Design, a: string, b: string) => {
  const laid = layoutOf(d);
  const s = laid.segments.find((x) => x.cells.includes(a) && x.cells.includes(b))!;
  return laid.dividers.find((v) => v.id === s.dividerId)!;
};

describe("a seam made free", () => {
  it("keeps its id, height and notch on every stretch, and builds that way", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    expect(isFree(d.layout)).toBe(true);
    const ac = between(d, "cA", "cC");
    const bd = between(d, "cB", "cD");
    // One stretch keeps d1's id; every stretch keeps its height and notch.
    expect([ac.id, bd.id]).toContain("d1");
    for (const v of [ac, bd]) {
      expect(v.height).toBe(20);
      expect(v.notch).toEqual({ width: 30 });
    }
    const g = generate({ ...d, bed: { w: 400, d: 400 } });
    for (const id of [ac.id, bd.id]) expect(g.layout.dividers.find((v) => v.id === id)!.effectiveHeight).toBe(20);
    // The seams on the other axis keep theirs too.
    expect(between(d, "cA", "cB").id).toBe("d2");
    expect(between(d, "cC", "cD").id).toBe("d3");
  });

  it("keeps settings set on a free wall through more drags", () => {
    let d = drag(rows(), ["cA"], "y", true, 20);
    d = drag(d, ["cB"], "y", true, 10);
    d = drag(d, ["cA"], "x", true, -15);
    for (const [a, b] of [
      ["cA", "cC"],
      ["cB", "cD"],
    ]) {
      const v = between(d, a, b);
      expect(v.height).toBe(20);
      expect(v.notch).toEqual({ width: 30 });
    }
  });

  it("takes a notch set or cleared on a seam between two pieces, and builds it (#306)", () => {
    let d = drag(rows(), ["cA"], "y", true, 20);
    const id = between(d, "cA", "cB").id;
    expect(between(d, "cA", "cB").notch).toBeUndefined();
    const vol = (x: Design) => generate(x).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);
    const before = vol(d);
    d = { ...d, layout: settleLayout(setNotch(d.layout, id, {}), innerRegion(d), d.wall) ?? d.layout };
    expect(between(d, "cA", "cB").notch).toEqual({});
    const g = generate(d);
    expect(g.layout.dividers.find((v) => v.id === id)!.effectiveNotch).not.toBeNull();
    // Both walls back to back are cut, and the tiles stay closed.
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    expect(vol(d)).toBeLessThan(before - 100);
    // Kept through a drag, and cleared again.
    d = drag(d, ["cB"], "y", true, 10);
    expect(between(d, "cA", "cB").notch).toEqual({});
    const ac = between(d, "cA", "cC").id;
    d = { ...d, layout: setNotch(setNotch(d.layout, id, undefined), ac, undefined) };
    expect(between(d, "cA", "cB").notch).toBeUndefined();
    expect(between(d, "cA", "cC").notch).toBeUndefined();
  });
});

describe("ids on a free root", () => {
  it("walls and gaps keep theirs through an edit elsewhere and a drag", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const ids = walls(d).map((v) => v.id).sort();
    const gap = layoutOf(d).compartments.find((c) => c.empty)!.id;
    // A split inside a piece, settled as the editor settles every edit.
    const split = { ...d, layout: settleLayout(splitCell(d.layout, "cD", "x", [{ mm: 40 }]), innerRegion(d), d.wall)! };
    expect(walls(split).map((v) => v.id).filter((id) => ids.includes(id)).sort()).toEqual(ids);
    expect(layoutOf(split).compartments.find((c) => c.empty)!.id).toBe(gap);
    // A drag that resizes the gap: still the same gap, the same walls.
    const dragged = drag(split, ["cB"], "y", true, 5);
    expect(layoutOf(dragged).compartments.find((c) => c.empty)!.id).toBe(gap);
    expect(walls(dragged).map((v) => v.id).filter((id) => ids.includes(id)).sort()).toEqual(ids);
    expect(layoutOf(dragged).problems).toEqual([]);
  });

  it("tiles take r<row>c<col> ids, as a tree's do", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const tiles = generate({ ...d, bed: { w: 400, d: 400 } }).tiles;
    expect(tiles.length).toBe(4);
    for (const t of tiles) expect(t.id).toBe(`r${t.row}c${t.col}`);
    expect(new Set(tiles.map((t) => t.id)).size).toBe(4);
  });
});

describe("an auto seam's pieces (the tile plan's cut)", () => {
  /** Two columns, each cut by the tile plan front | back (a 300 × 400 drawer on a 256 bed). */
  function columns(): Design {
    const d = newDesign("c", { w: 300, d: 400, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = setSeam(d.layout, "d1", "on");
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 200 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 200 }]);
    return d;
  }

  it("part to move on their own, keep the divider's kind, and are one piece again once they line up", () => {
    const d = columns();
    const cut = generate(d).layout.dividers.find((v) => v.id === "d2")!;
    expect(cut.seam && cut.seamMode).toBe("auto");
    // c1's right wall moves on its own: its column is parted at d2, still an auto seam.
    const moved = drag(d, ["c1"], "x", true, -20);
    const free = moved.layout as Extract<Design["layout"], { kind: "split" }>;
    expect(isFree(free)).toBe(true);
    expect(free.walls!.find((w) => w.id === "d2")?.seam).toBe("auto");
    expect(between(moved, "c1", "c3").seamMode).toBe("auto");
    // Back in line: the column is one piece again, d2 a divider of its tree.
    const back = drag(moved, ["c1"], "x", true, 20);
    const root = back.layout as typeof free;
    expect(root.walls!.some((w) => w.id === "d2")).toBe(false);
    const col = root.children.find((c) => c.kind === "split" && c.dividers.some((v) => v.id === "d2"));
    expect(col).toBeDefined();
    // A bigger bed: the tile plan no longer cuts there, one tile for the column.
    const big = generate({ ...back, bed: { w: 500, d: 500 } });
    expect(big.layout.dividers.find((v) => v.id === "d2")!.seam).toBe(false);
  });
});

describe("Fill, Grow, Join and Separate on a free root", () => {
  const free = () => drag(rows(), ["cA"], "y", true, 20);
  const gapOf = (d: Design) => layoutOf(d).compartments.find((c) => c.empty)!;

  it("Fill makes the gap a piece, its walls keeping their ids and settings", () => {
    const d = free();
    const g = gapOf(d);
    const beside = walls(d).filter((v) => layoutOf(d).segments.some((s) => s.dividerId === v.id && s.cells.includes(g.id)));
    const filled = fillFreeGap(d.layout, innerRegion(d), d.wall, g.id)!;
    const f = { ...d, layout: filled.layout };
    expect(layoutOf(f).problems).toEqual([]);
    expect(cells(f).get(filled.cell)!.empty).toBeUndefined();
    for (const v of beside) {
      const now = walls(f).find((x) => x.id === v.id)!;
      expect(now).toBeDefined();
      expect(now.height).toBe(v.height);
    }
  });

  it("Grow stretches a piece beside the gap over it; none where it would run into another", () => {
    // The pinwheel's middle: no one piece can take it without running into another.
    const p = free();
    expect(freeGrowOptions(p.layout, innerRegion(p), p.wall, gapOf(p).id)).toEqual([]);
    // cB's right wall pulled off the drawer's wall: cB, or cD behind it, grows back over the gap.
    const d = drag(p, ["cB"], "x", true, -30);
    const g = gapOf(d);
    const options = freeGrowOptions(d.layout, innerRegion(d), d.wall, g.id);
    const o = options.find((x) => x.ids.includes("cB"))!;
    expect(o.side).toEqual({ axis: "x", high: true });
    const grown = { ...d, layout: growFreePiece(d.layout, innerRegion(d), d.wall, g.id, o)! };
    expect(layoutOf(grown).problems).toEqual([]);
    // The gap it grew over is gone; the pinwheel's middle stays.
    expect(layoutOf(grown).compartments.some((c) => c.id === g.id)).toBe(false);
    expect(layoutOf(grown).compartments.filter((c) => c.empty).length).toBe(1);
    expect(cells(grown).get("cB")!.w).toBeCloseTo(cells(p).get("cB")!.w, 6);
  });

  it("Join makes two pieces that line up one, the seam a divider; refused where they don't", () => {
    // cB's top pushed up with cA's: cC and cD stand side by side, the same depth.
    const d = drag(free(), ["cB"], "y", true, 20);
    // cC and cD stand side by side, the same depth: joined, one piece.
    const cd = between(d, "cC", "cD").id;
    const joined = joinFreeWall(d.layout, innerRegion(d), d.wall, cd)!;
    expect(joined).not.toBeNull();
    const j = { ...d, layout: joined };
    expect(layoutOf(j).problems).toEqual([]);
    expect(walls(j).find((v) => v.id === cd)!.seamMode).toBe("auto");
    // In the pinwheel, cA and cB don't: cA is deeper.
    const p = free();
    expect(joinFreeWall(p.layout, innerRegion(p), p.wall, between(p, "cA", "cB").id)).toBeNull();
  });

  it("Separate inside a piece parts it into two pieces, the divider a seam between them", () => {
    let d = free();
    d = { ...d, layout: settleLayout(splitCell(d.layout, "cC", "x", [{ mm: 50 }]), innerRegion(d), d.wall)! };
    const v = between(d, "cC", "c1").id;
    const n = (x: Design) => (x.layout as { children: unknown[] }).children.length;
    const before = n(d);
    const parted = settleLayout(separateAt(d.layout, innerRegion(d), d.wall, v)!, innerRegion(d), d.wall)!;
    const p = { ...d, layout: parted };
    expect(n(p)).toBe(before + 1);
    expect(between(p, "cC", "c1").id).toBe(v);
    expect(between(p, "cC", "c1").seamMode).toBe("on");
  });

  it("dividers inside a free piece keep their height and notch edits", () => {
    let d = free();
    d = { ...d, layout: settleLayout(splitCell(d.layout, "cC", "x", [{ mm: 50 }]), innerRegion(d), d.wall)! };
    const v = between(d, "cC", "c1").id;
    d = { ...d, layout: setNotch(setDividerHeight(d.layout, v, 25), v, { width: 20 }) };
    expect(between(d, "cC", "c1").height).toBe(25);
    expect(between(d, "cC", "c1").notch).toEqual({ width: 20 });
  });
});

describe("a free root refitted to the drawer", () => {
  it("keeps lines on the far wall on it, the others where they were", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const wider = { ...d, drawer: { ...d.drawer, w: d.drawer.w + 40 } };
    const fitted = { ...wider, layout: refitFree(d.layout, innerRegion(d), innerRegion(wider)) };
    expect(layoutOf(fitted).problems).toEqual([]);
    const [was, now] = [cells(d), cells(fitted)];
    expect(now.get("cA")!.w).toBeCloseTo(was.get("cA")!.w, 6);
    expect(now.get("cB")!.w).toBeCloseTo(was.get("cB")!.w + 40, 6);
    expect(now.get("cD")!.w).toBeCloseTo(was.get("cD")!.w + 40, 6);
  });
});

describe("a free design's file", () => {
  it("round-trips through save and load, and validates", () => {
    let d = drag(rows(), ["cA"], "y", true, 20);
    d = drag(d, ["cB"], "x", false, -10);
    const again = loadDesign(serializeDesign(d));
    expect(again).toEqual(d);
    expect(() => validateDesign(again)).not.toThrow();
    expect(layoutOf(again)).toEqual(layoutOf(d));
  });

  it("v1 and v2 files load unchanged, as trees", () => {
    const d = rows();
    for (const v of [1, 2]) {
      const old = { ...JSON.parse(serializeDesign(d)), schemaVersion: v };
      const loaded = loadDesign(JSON.stringify(old));
      expect(loaded).toEqual({ ...old, schemaVersion: 3 });
      expect(isFree(loaded.layout)).toBe(false);
    }
  });
});

describe("a typed size (#214)", () => {
  it("lands exactly: a piece's wall leaving the drawer's wall goes on by what its new seam takes", () => {
    const d = rows();
    const p = printedPieceWall(d, generate(d).layout.dividers, ["cB"], { axis: "x", high: true })!;
    const shown = () => generate(d).layout.compartments.find((c) => c.id === "cB")!.w;
    const before = shown();
    const to = sizedWallLine(d, p, -20);
    const n = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, to)! };
    expect(generate(n).layout.compartments.find((c) => c.id === "cB")!.w).toBeCloseTo(before - 20, 6);
  });

  it("lands exactly on a seam's side too", () => {
    const d = rows();
    const p = printedPieceWall(d, generate(d).layout.dividers, ["cA"], { axis: "x", high: true })!;
    const before = generate(d).layout.compartments.find((c) => c.id === "cA")!.w;
    const n = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, sizedWallLine(d, p, 12.3))! };
    expect(generate(n).layout.compartments.find((c) => c.id === "cA")!.w).toBeCloseTo(before + 12.3, 6);
  });
  for (const [id, end] of [["cB", "min"], ["cA", "max"], ["cA", "min"]] as const) {
    it(`a Size row's range is in shown size: ${id}'s wall sent to its range's ${end} changes it by what sizedWallDelta says (#216)`, () => {
      // No notch: the far ends leave d1 narrower than it.
      const d = rows();
      if (d.layout.kind === "split") delete d.layout.dividers[0].notch;
      const p = printedPieceWall(d, generate(d).layout.dividers, [id], { axis: "x", high: true })!;
      const w = (x: Design) => generate(x).layout.compartments.find((c) => c.id === id)!.w;
      const to = p.range[end];
      const n = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, to)! };
      expect(w(n) - w(d)).toBeCloseTo(sizedWallDelta(d, p, to), 4);
      // And typed back: the size that end shows moves the wall there.
      expect(sizedWallLine(d, p, sizedWallDelta(d, p, to))).toBeCloseTo(to, 6);
    });
  }
});

describe("the drawer resized in the Design tab (#215 review)", () => {
  /** What the Design tab does: a structuredClone draft, its setter, then `refitDesign` as its flush applies it. */
  const designTab = (d: Design, set: (x: Design) => void) => {
    const draft = structuredClone(d);
    set(draft);
    return refitDesign(d, draft);
  };

  for (const by of [-40, 40]) {
    it(`refits free pieces to a drawer ${Math.abs(by)} mm ${by < 0 ? "narrower" : "wider"}: no piece outside it, no gap at its far wall`, () => {
      const d = drag(rows(), ["cA"], "y", true, 20);
      const n = designTab(d, (x) => (x.drawer.w += by));
      expect(layoutOf(n).problems).toEqual([]);
      expect(() => validateDesign(n)).not.toThrow();
      const [was, now] = [cells(d), cells(n)];
      // The far-wall pieces take the change; the gap is the pinwheel's, as it was.
      expect(now.get("cA")!.w).toBeCloseTo(was.get("cA")!.w, 6);
      expect(now.get("cB")!.w).toBeCloseTo(was.get("cB")!.w + by, 6);
      expect(now.get("cD")!.w).toBeCloseTo(was.get("cD")!.w + by, 6);
      expect(layoutOf(n).compartments.filter((c) => c.empty).length).toBe(1);
    });
  }

  it("refits for a new wall or clearance too, and leaves a tree, or a layout the edit changed, alone", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const thick = designTab(d, (x) => ((x.wall = 2), (x.clearance.x = 3)));
    expect(layoutOf(thick).problems).toEqual([]);
    const tree = rows();
    const wider = designTab(tree, (x) => (x.drawer.w += 40));
    expect(wider.layout).toEqual(tree.layout);
    const other = { ...d, drawer: { ...d.drawer, w: d.drawer.w + 40 }, layout: rows().layout };
    expect(refitDesign(d, other)).toBe(other);
  });

  it("an emptied field (NaN) moves no piece: every box stays a number", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    for (const set of [(x: Design) => (x.wall = NaN), (x: Design) => (x.clearance.x = NaN), (x: Design) => (x.drawer.w = NaN)]) {
      expect(designTab(d, set).layout).toEqual(d.layout);
    }
  });

  it("the Wall emptied and typed again: refitted from the last whole wall, never lost (the saved boxes were null)", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const refit = createDesignRefit();
    /** The Design tab's flush, as the editor runs it. */
    const typed = (cur: Design, set: (x: Design) => void) => {
      const draft = structuredClone(cur);
      set(draft);
      return refit(cur, draft);
    };
    const emptied = typed(d, (x) => (x.wall = NaN));
    const same = typed(emptied, (x) => (x.wall = d.wall));
    expect(same.layout).toEqual(d.layout);
    expect(() => validateDesign(JSON.parse(serializeDesign(same)))).not.toThrow();
    // Another wall: as if typed straight over the old one.
    const thin = typed(typed(same, (x) => (x.wall = NaN)), (x) => (x.wall = 2));
    expect(thin.layout).toEqual(designTab(d, (x) => (x.wall = 2)).layout);
    expect(layoutOf(thin).problems).toEqual([]);
  });

  it("stores every wall as laid out in the new drawer, so the next settle keeps their ids (#216)", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    const n = designTab(d, (x) => (x.drawer.w -= 40));
    const ids = (x: LayoutNode) => (isFree(x) ? freeParts(x, innerRegion(n)).walls.map((w) => [w.id, !!w.entry]) : []);
    expect(ids(n.layout).every(([, stored]) => stored)).toBe(true);
    expect(ids(settleLayout(n.layout, innerRegion(n), n.wall)!)).toEqual(ids(n.layout));
  });
});

describe("a free root's walls not stored yet (#216)", () => {
  it("are named d<n> past the highest divider id, as storing them names them", () => {
    const d = drag(rows(), ["cA"], "y", true, 20);
    if (!isFree(d.layout)) throw new Error("not free");
    const bare = { ...d.layout, walls: [] };
    const max = maxLayoutId(bare, "d");
    const temp = freeParts(bare, innerRegion(d)).walls.map((w) => w.id);
    expect(temp).toEqual(temp.map((_, k) => `d${max + 1 + k}`));
    const settled = settleLayout(bare, innerRegion(d), d.wall)!;
    expect(layoutOf({ ...d, layout: settled }).problems).toEqual([]);
  });
});
