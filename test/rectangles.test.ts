// No compartment may be an L (#264): opening a file splits each compartment that isn't a
// rectangle (notched by a stepped wall, or merged into an L) into rectangles. No wall moves;
// nothing else changes. Opening then straightens the walls (#266, straighten.test.ts): these
// tests check the split on its own.
import { describe, expect, it } from "vitest";
import {
  equalParts,
  layoutOf,
  loadDesign,
  serializeDesign,
  splitCell,
  innerRegion,
  openDesign,
  type Design,
  type LayoutNode,
  type Rect,
} from "../src/core/index.js";
import { rectangularLayout } from "../src/core/rectangles.js";
import { REPROS, asSaved } from "../src/scenarios/repros.js";
import { plainDesign, storeSegmentOffset } from "./fixtures.js";

/** Design `d` with its compartments split into rectangles, as opening it does before straightening its walls. */
const reopened = (d: Design): Design => ({ ...d, layout: rectangularLayout(d.layout, innerRegion(d), d.wall).layout });

const boxes = (d: Design) =>
  Object.fromEntries(layoutOf(d).compartments.map((c) => [c.id, [c.x, c.y, c.w, c.d].map((n) => Math.round(n * 100) / 100)]));
const shaped = (d: Design) => layoutOf(d).compartments.filter((c) => c.parts).map((c) => c.id);

const footprint = (v: Rect & { pieces?: Rect[] }): Rect[] => v.pieces ?? [v];
/** The area rects `rs` (not overlapping) share with rect `r`. */
const shared = (r: Rect, rs: Rect[]) =>
  rs.reduce((a, q) => a + Math.max(0, Math.min(r.x + r.w, q.x + q.w) - Math.max(r.x, q.x)) * Math.max(0, Math.min(r.y + r.d, q.y + q.d) - Math.max(r.y, q.y)), 0);
/** Each wall of `before`, as built, still stands where it did in `after`, under one wall or more. */
function wallsStand(before: Design, after: Design) {
  const now = layoutOf(after).dividers.flatMap(footprint);
  for (const v of layoutOf(before).dividers) for (const r of footprint(v)) expect(shared(r, now), `${v.id} moved`).toBeCloseTo(r.w * r.d, 3);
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
  d.layout = storeSegmentOffset(l, "d1", ["c4", "c6"], 40);
  return d;
}

// A 2 × 2, 240 × 180: c1 front left, c3 front right, c2 back left, c4 back right; c1, c3
// and c4 merged into an L round c2.
function mergedL(): Design {
  const d = plainDesign("t", { w: 240, d: 180, h: 50 }, { w: 256, d: 256 });
  // As an older plugin stored the merge: the front row one cell (its divider gone), c4 merged into it.
  d.layout = {
    kind: "split",
    axis: "y",
    children: [
      { kind: "cell", id: "c1" },
      { kind: "split", axis: "x", children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4", into: "c1" }], dividers: [{ id: "d3", at: { ratio: 0.5 } }] },
    ],
    dividers: [{ id: "d1", at: { ratio: 0.5 } }],
  };
  return d;
}

describe("splitting an older file's compartments", () => {
  it("splits a stepped wall's notched compartment at the jog, in line with the wall meeting it", () => {
    const before = stepped();
    expect(shaped(before)).toEqual(["c6"]);
    const after = reopened(before);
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
    const after = reopened(before);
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

  it("leaves a file of rectangles as it was", () => {
    const plain = plainDesign("t", { w: 240, d: 180, h: 50 }, { w: 256, d: 256 });
    plain.layout = splitCell(plain.layout, "c1", "x", equalParts(3));
    expect(reopened(plain).layout).toEqual(plain.layout);
    expect(loadDesign(serializeDesign({ ...plain, schemaVersion: 1 } as unknown as Design)).layout).toEqual(plain.layout);
  });

  it("splits a file of any version when it is opened", () => {
    for (const v of [1, 2, 3]) for (const d of [stepped(), mergedL()]) expect(shaped(loadDesign(serializeDesign({ ...d, schemaVersion: v } as unknown as Design))), `v${v}`).toEqual([]);
  });

  it("splits nothing more the second time: what it opened has every compartment a rectangle", () => {
    for (const d of [stepped(), mergedL(), ...REPROS.map((r) => asSaved(r.json))]) {
      const once = reopened(d);
      expect(rectangularLayout(once.layout, innerRegion(once), once.wall)).toEqual({ layout: once.layout, unsplit: [] });
    }
  });

  it("drops the segment entries the split leaves naming no segment, so none applies again after a resize", () => {
    const entries = (n: LayoutNode): string[] =>
      n.kind !== "split" ? [] : [...n.dividers.flatMap((v) => [...(v.segments ?? []), ...(v.parts ?? [])].map((e) => `${v.id} ${e.cells.join("|")}`)), ...n.children.flatMap(entries)];
    const live = (d: Design) => new Set(layoutOf(d).segments.map((x) => `${x.dividerId} ${x.cells.join("|")}`));
    for (const d of [stepped(), mergedL(), ...REPROS.map((r) => asSaved(r.json))]) {
      const once = reopened(d);
      const [now, was, own] = [live(once), live(d), new Set(entries(d.layout))];
      // Each names a segment, or is one of the file's own that named none to begin with.
      expect(entries(once.layout).filter((k) => !now.has(k) && !(own.has(k) && !was.has(k))), d.name).toEqual([]);
    }
  });

  it.each(REPROS.map((r) => [r.name, r.json] as const))("opens repro %s with every compartment a rectangle", (_, json) => {
    const before = asSaved(json);
    const after = reopened(before);
    expect(layoutOf(after).problems).toEqual([]);
    expect(shaped(after)).toEqual([]);
    wallsStand(before, after);
  });
});

describe("a v2 file opened, then resized", () => {
  // 300 × 300: a left column of three rows by ratio (c1, c3, c4 back), a full-depth right
  // column c2; d1's stretch beside c4 moved 10 mm right notches c2.
  const rows = (): Design => {
    const d = plainDesign("t", { w: 300, d: 300, h: 50 }, { w: 256, d: 256 });
    let l = splitCell(d.layout, "c1", "x", equalParts(2));
    l = splitCell(l, "c1", "y", equalParts(3));
    d.layout = storeSegmentOffset(l, "d1", ["c4", "c2"], 10);
    return d;
  };
  const line = (d: Design, id: string) => {
    const v = layoutOf(d).dividers.find((x) => x.id === id)!;
    return v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
  };

  it.each([200, 300, 400, 600])("keeps the jog's wall in line with the row wall, the drawer %i deep", (depth) => {
    const opened = reopened(rows());
    expect(shaped(rows())).toEqual(["c2"]);
    const resized = { ...opened, drawer: { ...opened.drawer, d: depth } };
    expect(layoutOf(resized).problems).toEqual([]);
    expect(shaped(resized)).toEqual([]);
    // d3, the back row wall, meets d1 at the jog; d4 splits c2 there.
    expect(line(resized, "d4")).toBeCloseTo(line(resized, "d3"), 6);
  });

  it("keeps it in line when the clearance changes too", () => {
    const opened = reopened(rows());
    const resized = { ...opened, clearance: { ...opened.clearance, y: 20 } };
    expect(shaped(resized)).toEqual([]);
    expect(line(resized, "d4")).toBeCloseTo(line(resized, "d3"), 6);
  });
});

describe("a v2 file the split can't make all rectangles", () => {
  // From a fuzz of random v2 designs (about 1 in 100 can't be split): every way of splitting
  // c3 at its step leaves a wall end the layout refuses (cut to 0 mm by d1's moved stretch).
  const design = (): Design => {
    const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: 256, d: 256 });
    d.wall = 1.6;
    d.layout = JSON.parse('{"kind":"split","axis":"y","children":[{"kind":"split","axis":"x","children":[{"kind":"cell","id":"c1"},{"kind":"split","axis":"x","children":[{"kind":"cell","id":"c3"},{"kind":"split","axis":"y","children":[{"kind":"cell","id":"c5"},{"kind":"cell","id":"c7"},{"kind":"cell","id":"c8"},{"kind":"cell","id":"c9"}],"dividers":[{"id":"d6","at":{"mm":35.5}},{"id":"d7","at":{"mm":73}},{"id":"d8","at":{"mm":112.5}}]},{"kind":"cell","id":"c6"}],"dividers":[{"id":"d4","at":{"mm":40},"segments":[{"cells":["c3","c5"],"offset":-10}]},{"id":"d5","at":{"mm":87},"segments":[{"cells":["c7","c6"],"offset":34.30000000000001}]}]},{"kind":"cell","id":"c4"}],"dividers":[{"id":"d2","at":{"ratio":0.34205231388329976}},{"id":"d3","at":{"ratio":0.6677565392354124}}]},{"kind":"cell","id":"c2"}],"dividers":[{"id":"d1","at":{"ratio":0.5113636363636364},"segments":[{"cells":["c1","c2"],"offset":-138.5},{"cells":["c6","c2"],"offset":92.5}]}]}') as LayoutNode;
    return d;
  };
  const v = (d: Design, schemaVersion: number) => serializeDesign({ ...d, schemaVersion } as Design);

  it("opens it with its walls back in line, and says which compartments changed shape (#278)", () => {
    expect(rectangularLayout(design().layout, innerRegion(design()), design().wall).unsplit.length).toBeGreaterThan(0);
    const was = shaped(design());
    for (const version of [2, 3]) {
      const { design: opened, reshaped } = openDesign(v(design(), version));
      expect(layoutOf(opened).problems).toEqual([]);
      expect(shaped(opened)).toEqual([]);
      expect(JSON.stringify(opened.layout)).not.toContain('"segments"');
      expect(reshaped).toEqual(expect.arrayContaining(was));
    }
  });

  it("says nothing for a file it splits", () => {
    expect(openDesign(v(stepped(), 2)).reshaped).toEqual([]);
  });
});

