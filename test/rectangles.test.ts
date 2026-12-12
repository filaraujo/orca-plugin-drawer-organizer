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
  innerRegion,
  openDesign,
  type Design,
  type LayoutNode,
  type Rect,
} from "../src/core/index.js";
import { rectangularLayout } from "../src/core/rectangles.js";
import { REPROS } from "../src/scenarios/repros.js";
import { plainDesign } from "./fixtures.js";

/** Design `d` saved by a plugin of schema `v`, then opened in this one. */
const reopened = (d: Design, v: number) => loadDesign(serializeDesign({ ...d, schemaVersion: v } as Design));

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

  it("splits nothing more the second time: what it opened has every compartment a rectangle", () => {
    for (const d of [stepped(), mergedL(), ...REPROS.map((r) => loadDesign({ ...JSON.parse(r.json), schemaVersion: 3 }))]) {
      const once = reopened(d, 2);
      // The split itself, run again on its own result, and the result saved as an older file again.
      expect(rectangularLayout(once.layout, innerRegion(once), once.wall)).toEqual({ layout: once.layout, unsplit: [] });
      expect(reopened(once, 2).layout).toEqual(once.layout);
    }
  });

  it("drops the segment entries the split leaves naming no segment, so none applies again after a resize", () => {
    const entries = (n: LayoutNode): string[] =>
      n.kind !== "split" ? [] : [...n.dividers.flatMap((v) => [...(v.segments ?? []), ...(v.parts ?? [])].map((e) => `${v.id} ${e.cells.join("|")}`)), ...n.children.flatMap(entries)];
    const live = (d: Design) => new Set(layoutOf(d).segments.map((x) => `${x.dividerId} ${x.cells.join("|")}`));
    for (const d of [stepped(), mergedL(), ...REPROS.map((r) => loadDesign({ ...JSON.parse(r.json), schemaVersion: 3 }))]) {
      const once = reopened(d, 2);
      const [now, was, own] = [live(once), live(d), new Set(entries(d.layout))];
      // Each names a segment, or is one of the file's own that named none to begin with.
      expect(entries(once.layout).filter((k) => !now.has(k) && !(own.has(k) && !was.has(k))), d.name).toEqual([]);
    }
  });

  it.each(REPROS.map((r) => [r.name, r.json] as const))("opens repro %s with every compartment a rectangle", (_, json) => {
    const before = loadDesign({ ...JSON.parse(json), schemaVersion: 3 });
    const after = loadDesign(json);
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
    d.layout = setSegmentOffset(l, "d1", ["c4", "c2"], 10);
    return d;
  };
  const line = (d: Design, id: string) => {
    const v = layoutOf(d).dividers.find((x) => x.id === id)!;
    return v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
  };

  it.each([200, 300, 400, 600])("keeps the jog's wall in line with the row wall, the drawer %i deep", (depth) => {
    const opened = reopened(rows(), 2);
    expect(shaped(rows())).toEqual(["c2"]);
    const resized = { ...opened, drawer: { ...opened.drawer, d: depth } };
    expect(layoutOf(resized).problems).toEqual([]);
    expect(shaped(resized)).toEqual([]);
    // d3, the back row wall, meets d1 at the jog; d4 splits c2 there.
    expect(line(resized, "d4")).toBeCloseTo(line(resized, "d3"), 6);
  });

  it("keeps it in line when the clearance changes too", () => {
    const opened = reopened(rows(), 2);
    const resized = { ...opened, clearance: { ...opened.clearance, y: 20 } };
    expect(shaped(resized)).toEqual([]);
    expect(line(resized, "d4")).toBeCloseTo(line(resized, "d3"), 6);
  });
});

describe("every repro opened, then resized", () => {
  const sizes = [-60, -40, -20, 20, 40, 80, 120, 150, 200];
  const cases = REPROS.flatMap((r) => (["w", "d"] as const).flatMap((axis) => sizes.map((by) => [r.name, axis, by, r.json] as const)));
  const resized = (d: Design, axis: "w" | "d", by: number): Design => ({ ...d, drawer: { ...d.drawer, [axis]: d.drawer[axis] + by } });

  // Its new walls follow the walls they continue, so no compartment turns notched again, and a
  // size where the file as saved lays out cleanly lays out cleanly split. Where the file as saved is
  // itself broken there (a compartment crushed to 0 mm by a moved segment, or a wall outside its
  // compartment), a new wall continuing a broken one may be broken with it, a few problems more.
  //
  // One size no split follows: i159-gap0-seed31-283 200 mm wider. The jog wall d15 continues d10,
  // which scales with the width, in a row whose wall d8 is fixed in mm; 200 mm wider, the saved
  // design's own step has moved past d8, and fixed walls can't follow it (no split found holds
  // there). Its walls then land outside their compartment: problems, still no notch.
  const beyond = new Set(["i159-gap0-seed31-283 w 200"]);
  it.each(cases)("%s, drawer %s %i mm", (name, axis, by, json) => {
    const saved = layoutOf(resized(loadDesign({ ...JSON.parse(json), schemaVersion: 3 }), axis, by));
    const opened = layoutOf(resized(loadDesign(json), axis, by));
    expect(opened.compartments.filter((c) => c.parts).map((c) => c.id)).toEqual([]);
    if (!saved.problems.length && !beyond.has(`${name} ${axis} ${by}`)) expect(opened.problems, "problems where the file as saved has none").toEqual([]);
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

  it("opens it as it was, and says which compartments stay notched", () => {
    const { design: opened, unsplit } = openDesign(v(design(), 2));
    expect(unsplit.length).toBeGreaterThan(0);
    expect(opened.layout).toEqual(design().layout);
    expect(shaped(opened)).toEqual(unsplit);
  });

  it("says nothing for a file it splits, nor for a v3 file", () => {
    expect(openDesign(v(stepped(), 2)).unsplit).toEqual([]);
    expect(openDesign(v(design(), 3)).unsplit).toEqual([]);
  });
});

