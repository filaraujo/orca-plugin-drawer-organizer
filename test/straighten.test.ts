// Opening a file straightens its stepped walls (#266): a layout holding a moved segment is
// rebuilt as a tree of splits without one, every compartment where it was. A pinwheel, which no
// tree of splits can hold, opens with its walls back in line (#278).
import { describe, expect, it } from "vitest";
import { innerRegion, type Design } from "../src/core/design.js";
import { computeLayout, splitCell, type ComputedLayout, type LayoutNode } from "../src/core/layout.js";
import { openDesign, serializeDesign } from "../src/core/persist.js";
import { rectangularLayout } from "../src/core/rectangles.js";
import { straightLayout } from "../src/core/straighten.js";
import { REPROS } from "../src/scenarios/repros.js";
import { plainDesign, storeSegmentOffset } from "./fixtures.js";

const laid = (d: Design) => computeLayout(d.layout, innerRegion(d), d.wall);
const moved = (l: ComputedLayout) => l.segments.filter((s) => Math.abs(s.offset) > 1e-9).map((s) => `${s.dividerId} ${s.cells.join("|")} ${s.offset}`);
const boxes = (l: ComputedLayout) =>
  Object.fromEntries(l.compartments.map((c) => [c.id, [c.x, c.y, c.w, c.d].map((v) => Math.round(v * 1e4) / 1e4)]));
/** Anything only an older file holds: a moved segment, crossing cut or part entry, a merged cell. */
const legacy = (n: LayoutNode): boolean =>
  n.kind === "cell" ? n.into !== undefined : n.dividers.some((d) => d.segments || d.cuts || d.parts) || n.children.some(legacy);
/** Design `d` saved by a plugin of schema `v`, then opened in this one. */
const reopened = (d: Design, v: number) => openDesign(serializeDesign({ ...d, schemaVersion: v } as Design));

/** The repro no tree of splits can hold: its moved segments wind c2, c3, c8 and c12 round c7. */
const PINWHEEL = "i159-seed31-180";

describe("opening a repro (#266)", () => {
  for (const r of REPROS.filter((x) => x.name !== PINWHEEL)) {
    for (const v of [2, 3]) {
      it(`${r.name}, saved as v${v}: no moved segment, every compartment where #264's split left it`, () => {
        const raw = { ...JSON.parse(r.json), schemaVersion: v };
        const { design, reshaped } = openDesign(raw);
        const after = laid(design);
        expect(reshaped).toEqual([]);
        expect(after.problems).toEqual([]);
        expect(moved(after)).toEqual([]);
        expect(legacy(design.layout)).toBe(false);
        const region = innerRegion(raw);
        const split = computeLayout(rectangularLayout(raw.layout, region, raw.wall).layout, region, raw.wall);
        expect(boxes(after)).toEqual(boxes(split));
      });
    }
  }

  it("opens the pinwheel with its walls back in line, naming the compartments that changed shape", () => {
    const raw = JSON.parse(REPROS.find((x) => x.name === PINWHEEL)!.json);
    for (const v of [2, 3]) {
      const { design, reshaped } = openDesign({ ...raw, schemaVersion: v });
      const after = laid(design);
      expect(after.problems).toEqual([]);
      expect(moved(after)).toEqual([]);
      expect(legacy(design.layout)).toBe(false);
      expect(after.compartments.filter((c) => c.parts)).toEqual([]);
      expect(reshaped).toEqual(expect.arrayContaining(["c2", "c8"]));
    }
  });

  it("leaves what it opened as it is the second time", () => {
    for (const r of REPROS) {
      const once = openDesign(r.json).design;
      expect(openDesign(serializeDesign(once)).design.layout, r.name).toEqual(once.layout);
    }
  });
});

describe("a step", () => {
  // 300 × 200. Columns first (d1): left c1 front, c3 back (d2); right c2 front, c4 back (d3),
  // d2 and d3 in line. The back stretch of d1 (c3 | c4) moved 20 right: a step at the crossing.
  const atCrossing = (): Design => {
    const d = plainDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    d.wall = 2;
    let l = splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]);
    l = splitCell(l, "c1", "y", [{ mm: 98 }]);
    l = splitCell(l, "c2", "y", [{ mm: 98 }]);
    d.layout = storeSegmentOffset(l, "d1", ["c3", "c4"], 20);
    return d;
  };

  it("at a crossing becomes rows first, each row parted at its own position", () => {
    const before = atCrossing();
    const was = laid(before);
    expect(moved(was)).toHaveLength(1);
    const { design, reshaped } = reopened(before, 3);
    const after = laid(design);
    expect(reshaped).toEqual([]);
    expect(moved(after)).toEqual([]);
    expect(boxes(after)).toEqual(boxes(was));
    expect(design.layout.kind === "split" && design.layout.axis).toBe("y");
    // The wall of each row: d1, and a new divider for the stretch that moved, the two 20 apart.
    const rows = after.dividers.filter((v) => v.axis === "x").sort((a, b) => a.y - b.y);
    expect(rows.map((v) => v.id)).toContain("d1");
    expect(rows[1].x - rows[0].x).toBeCloseTo(20, 6);
  });

  it("at a T: the wall meeting the jog runs through, each side parted at its own position", () => {
    // 300 × 200, rows: c1 front, c2 back (d1); the front row parted at x 100 (d2). d1's stretch
    // behind c3 moved 30 back notches c2; #264 splits c2 in line with d2, then the columns stand.
    const d = plainDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    d.wall = 2;
    let l = splitCell(d.layout, "c1", "y", [{ mm: 98 }]);
    l = splitCell(l, "c1", "x", [{ mm: 98 }]);
    d.layout = storeSegmentOffset(l, "d1", ["c3", "c2"], 30);
    const region = innerRegion(d);
    const split = computeLayout(rectangularLayout(d.layout, region, d.wall).layout, region, d.wall);
    const { design, reshaped } = reopened(d, 2);
    const after = laid(design);
    expect(reshaped).toEqual([]);
    expect(moved(after)).toEqual([]);
    expect(boxes(after)).toEqual(boxes(split));
    expect(design.layout.kind === "split" && design.layout.axis).toBe("x");
    // d2 keeps its id and now runs front to back; each column's row wall where it stood.
    const d2 = after.dividers.find((v) => v.id === "d2")!;
    expect(d2.d).toBeCloseTo(region.d, 6);
    const rows = after.dividers.filter((v) => v.axis === "y").sort((a, b) => a.x - b.x);
    expect(rows).toHaveLength(2);
    expect(rows[1].y - rows[0].y).toBeCloseTo(30, 6);
  });

  it("keeps the moved wall's height on each of its walls, its one notch on the wall keeping its id", () => {
    const d = atCrossing();
    d.layout = { ...(d.layout as Extract<LayoutNode, { kind: "split" }>) };
    const root = d.layout as Extract<LayoutNode, { kind: "split" }>;
    root.dividers = root.dividers.map((v) => (v.id === "d1" ? { ...v, height: 30, notch: { width: 20 } } : v));
    const { design } = reopened(d, 3);
    const rows = laid(design).dividers.filter((v) => v.axis === "x");
    expect(rows).toHaveLength(2);
    for (const v of rows) expect(v.height).toBe(30);
    expect(rows.map((v) => [v.id, v.notch])).toEqual(expect.arrayContaining([["d1", { width: 20 }]]));
    expect(rows.filter((v) => v.notch)).toHaveLength(1);
  });

  it("keeps a ratio a ratio, so the walls still scale with the drawer", () => {
    const { design } = reopened(atCrossing(), 3);
    const walls = (n: LayoutNode): { at: unknown }[] => (n.kind === "split" ? [...n.dividers, ...n.children.flatMap(walls)] : []);
    const rows = walls(design.layout).filter((v) => "ratio" in (v.at as object));
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });
});

describe("straightLayout", () => {
  it("leaves a layout with nothing to straighten as it is", () => {
    const d = plainDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    d.layout = splitCell(splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]), "c1", "y", [{ ratio: 0.5 }]);
    expect(straightLayout(d.layout, innerRegion(d), d.wall)).toEqual({ layout: d.layout, reshaped: [] });
  });
});

describe("a gap on a tree (#202, before #214)", () => {
  it("opens as a free layout, every compartment and the gap where they were (#278)", () => {
    const d = plainDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    const l = splitCell(d.layout, "c1", "x", [{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
    d.layout = l.kind === "split" ? { ...l, children: l.children.map((c) => (c.kind === "cell" && c.id === "c2" ? { ...c, empty: true as const } : c)) } : l;
    const was = laid(d);
    expect(was.compartments.filter((c) => c.empty)).toHaveLength(1);
    const { design } = reopened(d, 3);
    expect(design.layout.kind === "split" && Array.isArray(design.layout.free)).toBe(true);
    const after = laid(design);
    expect(after.problems).toEqual([]);
    const full = (l: ComputedLayout) => boxes({ ...l, compartments: l.compartments.filter((c) => !c.empty) });
    expect(full(after)).toEqual(full(was));
    expect(after.compartments.filter((c) => c.empty).map((c) => [c.x, c.y, c.w, c.d])).toEqual(was.compartments.filter((c) => c.empty).map((c) => [c.x, c.y, c.w, c.d]));
  });
});
