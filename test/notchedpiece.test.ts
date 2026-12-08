// A piece stepped by moved segments over a floor seam (#173): the owner's
// layout. Front row c1 (A) | c3, back row c2 | c4 | c5 | c6 | c7; c3's back wall
// (its segments against c5, c6 and c7) moved 24.4 mm back, so c3 runs over the
// d1 floor seam and joins c5..c7 into piece B. Bed 256 with d4 a seam.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setSeam, setSegmentOffset, splitCell, type Design } from "../src/core/index.js";
import { outlinedByFloor } from "../src/app/floorshape.js";
import { cellsOf, itemModel, type ModelSpec } from "../src/app/itemModel.js";
import { pieceColors } from "../src/app/cellcolors.js";
import { canMove, resizeSettled, sizeAxis, type MovingWall, type RunProbe } from "../src/app/resize.js";
import { moveRun, runRange } from "../src/app/segmove.js";
import { barItems, printedPieces, tileNames } from "../src/app/tilebar.js";
import { pieceRun, pressWall, runSpans, selectedRun, sidePressed } from "../src/app/wallpick.js";
import { FACE, faceKinds, splitAtCells, toDrawer } from "../src/app/modelface.js";
import type { Rect, WallSegment } from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

function notched(): Design {
  const d = plainDesign("t", { w: 380, d: 300, h: 60 }, { w: 256, d: 256 });
  let l = splitCell(d.layout, "c1", "y", [{ mm: 79.1 }]);
  l = splitCell(l, "c1", "x", [{ mm: 185.7 }]);
  l = splitCell(l, "c2", "x", [{ mm: 73.7 }, { mm: 146.5 }, { mm: 221 }, { mm: 294.7 }]);
  for (const c of ["c5", "c6", "c7"]) l = setSegmentOffset(l, "d1", ["c3", c], 24.4);
  d.layout = setSeam(l, "d4", "on");
  return d;
}

const lookup = (d: Design) => {
  const pieces = printedPieces(d, generate(d));
  return (id: string) => pieces.find((p) => p.ids.includes(id))?.ids;
};

describe("the owner's layout", () => {
  it("keeps its pieces, colours and tile names", () => {
    const d = notched();
    const r = generate(d);
    expect(printedPieces(d, r).map((p) => [p.name, p.ids])).toEqual([
      ["A", ["c1"]],
      ["B", ["c3", "c5", "c6", "c7"]],
      ["C", ["c2", "c4"]],
    ]);
    expect([...tileNames(d, r).values()]).toEqual(["A.1", "B.1", "C.1", "B.2"]);
    const color = pieceColors(d, r);
    expect(new Set(["c3", "c5", "c6", "c7"].map((id) => color.get(id)))).toHaveLength(1);
    expect(color.get("c1")).not.toEqual(color.get("c3"));
    expect(color.get("c2")).not.toEqual(color.get("c3"));
  });
});

describe("selection outline", () => {
  it("outlines a rectangle bounded by moved segments by its floor, not the dividers' boxes", () => {
    const d = notched();
    const lay = layoutOf(d);
    const cell = (id: string) => generate(d).layout.compartments.find((c) => c.id === id)!;
    expect(cell("c3").parts).toBeUndefined();
    expect(outlinedByFloor(cell("c3"), lay.segments)).toBe(true);
    // A's walls are all in line: its box outline still sits on them.
    expect(outlinedByFloor(cell("c1"), lay.segments)).toBe(false);
  });
});

/** The editor's probe: the run moved together, as a piece wall's range is found. */
const probeOf =
  (d: Design): RunProbe =>
  (run) =>
    runRange((delta) => layoutOf({ ...d, layout: moveRun(d.layout, run, delta) }).problems.length === 0, 400);

describe("Size rows of a compartment behind moved segments", () => {
  const row = (d: Design) => sizeAxis(d.layout, layoutOf(d), generate(d).layout.compartments, "c3", "y", undefined, probeOf(d))!;

  it("takes its range from the run moved together, not each segment's own", () => {
    const d = notched();
    const raw = layoutOf(d);
    const shown = generate(d).layout.compartments;
    // A segment whose own range is gone (a neighbour pins it, or it's short): the run still moves as one.
    const pinned = { ...raw, segments: raw.segments.map((s) => (s.cells.join("|") === "c3|c6" ? { ...s, range: null } : s)) };
    // Each segment's own range: no depth row at all.
    expect(sizeAxis(d.layout, pinned, shown, "c3", "y")).toBeNull();
    const r = sizeAxis(d.layout, pinned, shown, "c3", "y", undefined, probeOf(d))!;
    const w = r.walls[1] as MovingWall;
    expect(canMove(w)).toBe(true);
    // Its ends are inside the probed range: as far as the layout takes the run, either way.
    const range = probeOf(d)(raw.segments.filter((s) => s.cells[0] === "c3" && s.dividerId === "d1"))!;
    expect(w.min).toBeGreaterThanOrEqual(r.size + range.min - 1e-6);
    expect(w.max).toBeLessThanOrEqual(r.size + range.max + 1e-6);
    expect(w.min).toBeLessThan(r.size);
    expect(w.max).toBeGreaterThan(r.size);
  });

  it("moves c3's segments, not d1, and resizes only the compartments across them", () => {
    const d = notched();
    const r = row(d);
    const w = r.walls[r.side] as MovingWall;
    expect(r.side).toBe(1);
    expect(canMove(w)).toBe(true);
    expect(w.segments).toEqual([
      ["c3", "c5"],
      ["c3", "c6"],
      ["c3", "c7"],
    ]);
    expect(w.u).toBeCloseTo(24.4, 6);
    expect(w.resizes.sort()).toEqual(["c5", "c6", "c7"]);
  });

  it("types a depth by moving the segments together, A and C untouched", () => {
    const d = notched();
    const r = row(d);
    const before = layoutOf(d).compartments;
    const out = resizeSettled(d.layout, r, "c3", r.size + 10, (layout) => generate({ ...d, layout }).layout.compartments);
    if (!("layout" in out)) throw new Error(out.error);
    const after = layoutOf({ ...d, layout: out.layout });
    for (const id of ["c1", "c2", "c4"]) {
      const [a, b] = [before, after.compartments].map((cs) => cs.find((c) => c.id === id)!);
      expect(b.d).toBeCloseTo(a.d, 6);
    }
    expect(after.segments.filter((s) => s.dividerId === "d1" && s.cells[0] === "c3").map((s) => s.offset)).toEqual([34.4, 34.4, 34.4]);
    expect(after.segments.find((s) => s.cells.join("|") === "c1|c5")?.offset).toBe(0);
  });
});

describe("pressing the moved wall over a floor seam", () => {
  // Along d1 under c6, x 260; the moved wall stands at y ≈ 106 (its line 81.5).
  for (const [name, across] of [
    ["from c3's side", 104],
    ["from c6's side", 108],
  ] as const) {
    it(`${name}: the wall of c3's segments at its own place, never the seam stub`, () => {
      const d = notched();
      const segs = layoutOf(d).segments;
      const pieceOf = lookup(d);
      const side = sidePressed(segs, "d1", 260, across, 81.5);
      const { now } = pressWall(null, segs, "d1", 260, { side, pieceOf });
      const run = selectedRun(now, segs, pieceOf)!;
      expect(run.map((s) => s.cells.join("|"))).toEqual(["c3|c5", "c3|c6", "c3|c7"]);
      expect(run.every((s) => s.offset === 24.4)).toBe(true);
    });
  }

  it("the seam stub under c5's notch stays B's wall on the seam alone", () => {
    const d = notched();
    const segs = layoutOf(d).segments;
    const pieceOf = lookup(d);
    // Under c5's notch, x 170, just behind the seam line.
    const { now } = pressWall(null, segs, "d1", 170, { side: 1, pieceOf });
    expect(selectedRun(now, segs, pieceOf)?.map((s) => s.cells.join("|"))).toEqual(["c1|c5"]);
  });
});

describe("the strip card of a stepped piece", () => {
  const C = Math.cos(Math.PI / 6);
  const piece = (d: Design) => barItems(d, generate(d), []).find((i) => i.kind === "piece" && i.name === "B")!.model as Extract<ModelSpec, { kind: "tray" }>;
  /** Area of the polygons drawn in a fill colour, px². */
  const area = (svg: string, fill: string) =>
    [...svg.matchAll(/<polygon points="([^"]+)" fill="([^"]+)"/g)]
      .filter((m) => m[2] === fill)
      .map((m) => m[1].split(" ").map((p) => p.split(",").map(Number)))
      .reduce((sum, pts) => sum + Math.abs(pts.reduce((a, [x, y], i) => a + x * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * y, 0)) / 2, 0);
  const rightmost = (svg: string) => Math.max(...[...svg.matchAll(/points="([^"]+)"/g)].flatMap((m) => m[1].split(" ").map((p) => Number(p.split(",")[0]))));
  const box = { w: 700, h: 700 };

  it("draws the whole outline, its float32 edges meeting the plan's", () => {
    const model = piece(notched());
    // The cut compartments' sizes are float32: the outline's edges miss each other by ~2e-6.
    expect(model.outline!.some((r) => Math.abs(r.x + r.w - model.w) > 1e-9 && Math.abs(r.x + r.w - model.w) < 1e-4)).toBe(true);
    const svg = itemModel(model, box);
    const width = Number(svg.match(/width="([\d.]+)"/)![1]);
    // The back right corner is drawn: the body reaches the drawing's right edge.
    expect(rightmost(svg)).toBeCloseTo(width, 0);
    expect(width).toBeCloseTo((model.w + model.d) * C * Math.min(box.w / ((model.w + model.d) * C), box.h / ((model.w + model.d) * 0.5 + model.h)), 1);
  });

  it("hollows the floor across the seam as one region, not strip by strip", () => {
    const model = piece(notched());
    // The same L as two rectangles: the front, and the back with its strips merged.
    const [front, ...back] = model.outline!;
    const merged = { x: Math.min(...back.map((r) => r.x)), y: Math.min(...back.map((r) => r.y)), w: 0, d: 0 };
    merged.w = Math.max(...back.map((r) => r.x + r.w)) - merged.x;
    merged.d = Math.max(...back.map((r) => r.y + r.d)) - merged.y;
    const floor = model.colors.floor;
    const split = area(itemModel({ ...model, dividers: [] }, box), floor);
    const whole = area(itemModel({ ...model, dividers: [], outline: [front, merged] }, box), floor);
    expect(split).toBeGreaterThan(0);
    expect(Math.abs(split - whole) / whole).toBeLessThan(1e-3);
  });
});

describe("seam walls moved off all along (#167, Scout's #174 review)", () => {
  // Piece B (c1) left, C (c3..c6) right, E (c2) behind both; d1 and d2 seams. Every
  // segment of d1 moved 20 mm back: each has one piece on both sides.
  function allMoved(): Design {
    const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: 500, d: 500 });
    d.wall = 2;
    let l = splitCell(d.layout, "c1", "y", [{ mm: 200 }]);
    l = splitCell(l, "c1", "x", [{ mm: 100 }]);
    l = splitCell(l, "c3", "x", [{ mm: 70 }, { mm: 140 }, { mm: 210 }]);
    l = setSeam(setSeam(l, "d1", "on"), "d2", "on");
    const run = layoutOf({ ...d, layout: l }).segments.filter((s) => s.dividerId === "d1");
    d.layout = moveRun(l, run, 20);
    return d;
  }

  it("a press picks the full wall, never a lone segment", () => {
    const d = allMoved();
    const segs = layoutOf(d).segments;
    const pieceOf = lookup(d);
    for (const side of [0, 1] as const) expect(pressWall(null, segs, "d1", 380, { side, pieceOf }).now).toEqual({ kind: "divider", id: "d1" });
  });

  it("keeps a piece wall dragged off its seam whole, whatever pieces it joins", () => {
    // P's wall s1, s2, s3 moved off together: s1 and s2 now join P to the compartment
    // behind them, s3's stays in another piece. Still all three: one drag, one line-up.
    const seg = (lo: string, hi: string, from: number): WallSegment =>
      ({ dividerId: "d1", axis: "y", cells: [lo, hi], from, to: from + 50, offset: 20, rect: { x: from, y: 120, w: 50, d: 2 }, room: [50, 50], lockedBy: [], range: { min: -40, max: 40 } }) as WallSegment;
    const run = [seg("p1", "q1", 0), seg("p2", "q1", 52), seg("p3", "r1", 104)];
    expect(pieceRun(run, "d1", ["p1", "p2", "p3", "q1"], 0)).toEqual(run);
    // In line somewhere: the moved ones inside the piece drop out (#173).
    const mixed = [{ ...run[0], offset: 0 }, run[1], run[2]];
    expect(pieceRun(mixed, "d1", ["p1", "p2", "p3", "q1"], 0)).toEqual([mixed[0], mixed[2]]);
  });
});

describe("the model's grid", () => {
  it("snaps each line against the last one kept, so a chain of near values keeps its far end", () => {
    const { xs } = cellsOf([{ x: 0, y: 0, w: 2, d: 2 }], [1, 1.0008, 1.0016, 1.0024]);
    expect(xs).toEqual([0, 1, 1.0016, 2]);
  });
});

describe("a selected piece wall's highlight leaves the jog out (#175)", () => {
  /** A tile's STL as a non-indexed mesh with flat normals, as the 3D view colours it. */
  function readMesh(stl: Uint8Array) {
    const view = new DataView(stl.buffer, stl.byteOffset, stl.byteLength);
    const n = view.getUint32(80, true);
    const position = new Float32Array(n * 9);
    const normal = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) {
      const p = [0, 1, 2].map((v) => [0, 1, 2].map((k) => view.getFloat32(84 + t * 50 + 12 + v * 12 + k * 4, true)));
      const u = p[1].map((c, k) => c - p[0][k]);
      const w = p[2].map((c, k) => c - p[0][k]);
      const cr = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const len = Math.hypot(...cr) || 1;
      for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) (position[t * 9 + v * 3 + k] = p[v][k]), (normal[t * 9 + v * 3 + k] = cr[k] / len);
    }
    return { position, normal };
  }
  const SEL: number[] = [FACE.selTop, FACE.selY, FACE.selX];
  /** Wall faces teal in 3D with `divider` selected: each triangle's centre, in the drawer. */
  function teal(d: Design, divider: Parameters<typeof faceKinds>[4]) {
    const r = generate(d);
    const cells = r.layout.compartments.map((c) => ({ x: c.x, y: c.y, w: c.w, d: c.d, ...(c.parts ? { parts: c.parts } : {}) }));
    return r.tiles.flatMap((tile) => {
      const m = readMesh(tile.stl);
      const { position, normal } = splitAtCells(m.position, m.normal, tile, cells);
      const kinds = faceKinds(position, normal, tile, { floor: d.floor, scoop: d.scoop }, divider);
      const out: [number, number][] = [];
      kinds.forEach((k, t) => {
        if (!SEL.includes(k)) return;
        const cs = [0, 3, 6].map((o) => toDrawer(tile, position[t * 9 + o], position[t * 9 + o + 1]));
        out.push([(cs[0][0] + cs[1][0] + cs[2][0]) / 3, (cs[0][1] + cs[1][1] + cs[2][1]) / 3]);
      });
      return out;
    });
  }
  /** d1's jog, where the moved wall steps back to the seam: the piece wider than the wall. */
  const jogOf = (d: Design) => {
    const v = generate(d).layout.dividers.find((x) => x.id === "d1")!;
    return v.pieces!.find((p) => p.w <= d.wall + 1e-6)!;
  };
  /** In a rect, short of its ends along y (a jog's ends meet the walls it joins). */
  const inJog = (j: Rect, [x, y]: [number, number]) => x > j.x - 1e-3 && x < j.x + j.w + 1e-3 && y > j.y + j.w && y < j.y + j.d - j.w;

  for (const [name, along, side, cells] of [
    ["B's moved wall, from c3", 260, 0, ["c3|c5", "c3|c6", "c3|c7"]],
    ["B's seam stub, from c5", 170, 1, ["c1|c5"]],
  ] as const) {
    it(`${name}: its segments alone, on the plan and in 3D`, () => {
      const d = notched();
      const segs = layoutOf(d).segments;
      const pieceOf = lookup(d);
      const { now } = pressWall(null, segs, "d1", along, { side, pieceOf });
      const run = selectedRun(now, segs, pieceOf)!;
      expect(run.map((s) => s.cells.join("|"))).toEqual(cells);
      const spans = runSpans(run, d.wall);
      // One stretch, the segments joined across their junctions, ending where the jog starts.
      expect(spans).toHaveLength(1);
      const jog = jogOf(d);
      const [s] = spans;
      expect(s.from >= jog.x + jog.w - 1e-6 || s.to <= jog.x + 1e-6).toBe(true);
      // 3D: the run's footprint marks its wall, and nothing on the jog.
      const v = generate(d).layout.dividers.find((x) => x.id === "d1")!;
      const marked = teal(d, spans.map((x) => x.rect));
      expect(marked.filter((p) => inJog(jog, p))).toEqual([]);
      if (s.offset) expect(marked.length).toBeGreaterThan(0);
      // The whole divider, as before #175, marks the jog: the check above sees it.
      expect(teal(d, v.pieces!).filter((p) => inJog(jog, p)).length).toBeGreaterThan(0);
    });
  }
});
