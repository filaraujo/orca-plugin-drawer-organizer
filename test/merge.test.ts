import { beforeAll, describe, expect, it } from "vitest";
import {
  canMerge,
  generate,
  initGeometry,
  loadDesign,
  mergeCells,
  mergedCells,
  newDesign,
  removeDivider,
  serializeDesign,
  setSegmentOffset,
  splitCell,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { layoutOf } from "../src/core/design.js";
import type { Rect } from "../src/core/layout.js";

// Drawer 200×150: inner region x 1.6..196.4, y 1.6..145.4, walls 1.6.
const base = (): Design => newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
const area = (rs: readonly Rect[]) => rs.reduce((a, r) => a + r.w * r.d, 0);
const floor = (d: Design, id: string) => {
  const c = layoutOf(d).compartments.find((x) => x.id === id);
  expect(c).toBeDefined();
  return c!.parts ?? [c!];
};
const ids = (d: Design) =>
  layoutOf(d)
    .compartments.map((c) => c.id)
    .sort();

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

beforeAll(async () => {
  await initGeometry();
});

describe("merging compartments (#182)", () => {
  it("drops the divider between two compartments side by side in one split", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
    const before = area(floor(d, "c1")) + area(floor(d, "c2"));
    const x3 = floor(d, "c3")[0].x;
    d.layout = mergeCells(d.layout, ["c2", "c1"], 1.6);
    expect(ids(d)).toEqual(["c1", "c3"]);
    expect(JSON.stringify(d.layout)).not.toContain("into");
    expect(area(floor(d, "c1"))).toBeCloseTo(before + 1.6 * 143.8, 6);
    // The wall that stays doesn't move.
    expect(floor(d, "c3")[0].x).toBeCloseTo(x3, 6);
  });

  it("merges an L into one notched compartment, its wall left only where it still divides", () => {
    const d = tee();
    const before = area(floor(d, "c1")) + area(floor(d, "c2"));
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    expect(ids(d)).toEqual(["c1", "c3"]);
    expect(mergedCells(d.layout).get("c1")).toEqual(["c1", "c2"]);
    const l = layoutOf(d);
    expect(l.problems).toEqual([]);
    const c1 = l.compartments.find((c) => c.id === "c1")!;
    expect(c1.parts?.length).toBeGreaterThan(1);
    // The band of d1 behind c1 and in front of c2, 100 mm long, is floor now.
    expect(area(c1.parts!)).toBeCloseTo(before + 1.6 * 100, 6);
    // d1 stands only under c3 (and where d2 meets it).
    const d1 = l.dividers.find((v) => v.id === "d1")!;
    expect(Math.min(...d1.pieces!.map((p) => p.x))).toBeCloseTo(1.6 + 100, 6);
    // No segment between the merged cells; c3's are named by c1.
    expect(l.segments.map((s) => `${s.dividerId}:${s.cells.join("|")}`).sort()).toEqual(["d1:c1|c3", "d2:c1|c3"]);
    expect(() => generate(d)).not.toThrow();
  });

  it("merges across a crossing into one rectangle, the walls meeting there still joined", () => {
    const d = grid();
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    const l = layoutOf(d);
    expect(l.problems).toEqual([]);
    const c1 = l.compartments.find((c) => c.id === "c1")!;
    expect(c1.parts).toBeUndefined();
    expect(c1.w).toBeCloseTo(194.8, 6);
    // d1 keeps its back stretch and the post the two walls meet at.
    const d1 = l.dividers.find((v) => v.id === "d1")!;
    expect(Math.min(...d1.pieces!.map((p) => p.y))).toBeCloseTo(1.6 + 60, 6);
    expect(() => generate(d)).not.toThrow();
  });

  it("moves no wall when ratio dividers either side of a dropped one stay (thirds, quarters)", () => {
    for (const n of [3, 4, 5]) {
      for (let k = 1; k < n; k++) {
        const d = base();
        d.layout = splitCell(
          d.layout,
          "c1",
          "x",
          Array.from({ length: n - 1 }, (_, i) => ({ ratio: (i + 1) / n })),
        );
        const before = layoutOf(d).dividers.map((v) => [v.id, v.x] as const);
        // Merge the parts either side of the k-th divider.
        d.layout = mergeCells(d.layout, [k === 1 ? "c1" : `c${k}`, `c${k + 1}`], 1.6);
        const after = new Map(layoutOf(d).dividers.map((v) => [v.id, v.x]));
        for (const [id, x] of before) if (id !== `d${k}`) expect(after.get(id), `${n} parts, merge at d${k}: ${id}`).toBeCloseTo(x, 9);
        // Still where it stood at another drawer width.
        const wide = { ...d, drawer: { ...d.drawer, w: 300 } };
        const fresh = base();
        fresh.drawer = { ...fresh.drawer, w: 300 };
        fresh.layout = splitCell(
          fresh.layout,
          "c1",
          "x",
          Array.from({ length: n - 1 }, (_, i) => ({ ratio: (i + 1) / n })),
        );
        const want = new Map(layoutOf(fresh).dividers.map((v) => [v.id, v.x]));
        for (const v of layoutOf(wide).dividers) expect(v.x).toBeCloseTo(want.get(v.id)!, 9);
      }
    }
  });

  it("lines up moved segments of two merged cells that would share one stretch", () => {
    // Back row c2 | c3 (d2), front row c1 | c4 (d3), not in line: d1 is c1|c2, c4|c2, c4|c3.
    const d = tee();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 50 }]);
    d.layout = setSegmentOffset(d.layout, "d1", ["c4", "c3"], 5);
    d.layout = setSegmentOffset(d.layout, "d1", ["c4", "c2"], -5);
    expect(layoutOf(d).problems).toEqual([]);
    // c2 and c3 merged: both stretches would be c4|c2; they line up rather than one jumping.
    d.layout = mergeCells(d.layout, ["c2", "c3"], 1.6);
    const l = layoutOf(d);
    expect(l.problems).toEqual([]);
    expect(l.segments.filter((s) => s.dividerId === "d1").map((s) => s.offset)).toEqual([0, 0]);
  });

  it("names the merged compartment in problems, never a cell merged into it", () => {
    const d = tee();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 50 }]);
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    // c4|c1 on d1 is c4 against the merged-in cell c2: pushed 200 mm into it.
    d.layout = setSegmentOffset(d.layout, "d1", ["c4", "c1"], 200);
    const text = layoutOf(d).problems.join("\n");
    expect(text).toMatch(/segment c4\|c1/);
    expect(text).not.toMatch(/\bc2\b/);
  });

  it("merging every compartment leaves one", () => {
    const d = grid();
    d.layout = mergeCells(d.layout, ["c1", "c2", "c3", "c4"], 1.6);
    expect(d.layout).toEqual({ kind: "cell", id: "c1" });
  });

  it("merges a merged compartment with another", () => {
    const d = tee();
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    d.layout = mergeCells(d.layout, ["c1", "c3"], 1.6);
    expect(d.layout).toEqual({ kind: "cell", id: "c1" });
  });

  it("keeps a moved segment of a merged compartment, now named by it", () => {
    // tee() with the front row cut at 50 mm too (d3, c4): d1 is c1|c2, c4|c2, c4|c3.
    const d = tee();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 50 }]);
    d.layout = setSegmentOffset(d.layout, "d1", ["c4", "c2"], 5);
    expect(layoutOf(d).problems).toEqual([]);
    const layout = d.layout;
    d.layout = mergeCells(layout, ["c1", "c2"], 1.6);
    const l = layoutOf(d);
    expect(l.problems).toEqual([]);
    expect(l.segments.find((s) => s.dividerId === "d1" && s.cells[0] === "c4" && s.cells[1] === "c1")).toMatchObject({ offset: 5 });
    const lined = {
      ...d,
      layout: mergeCells(layout, ["c1", "c2"], 1.6, false),
    };
    expect(layoutOf(lined).segments.filter((s) => s.offset !== 0)).toEqual([]);
  });

  it("reports compartments merged without touching", () => {
    const d = grid();
    d.layout = mergeCells(d.layout, ["c1", "c4"], 1.6);
    expect(layoutOf(d).problems.join()).toMatch(/c1 is merged with a compartment it doesn't touch/);
  });

  it("removing a wall of a merged compartment keeps it merged", () => {
    const d = tee();
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    d.layout = removeDivider(d.layout, "d2", 1.6);
    // c2 and c3 became one cell, still part of c1: the drawer is one compartment, no hidden d1.
    expect(d.layout).toEqual({ kind: "cell", id: "c1" });
    expect(ids(d)).toEqual(["c1"]);
    expect(layoutOf(d).problems).toEqual([]);
  });

  it("removing an unrelated wall keeps a merged compartment's moved segments", () => {
    // Front row c1 | [c4 in front of c3 | c6], back row c2 | c5; d1 between the rows.
    const d = base();
    const cell = (id: string, into?: string): LayoutNode => ({ kind: "cell", id, ...(into ? { into } : {}) });
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        {
          kind: "split",
          axis: "x",
          children: [
            cell("c1"),
            {
              kind: "split",
              axis: "y",
              children: [
                cell("c4"),
                { kind: "split", axis: "x", children: [cell("c3"), cell("c6")], dividers: [{ id: "d5", at: { mm: 50 } }] },
              ],
              dividers: [{ id: "d3", at: { mm: 30 } }],
            },
          ],
          dividers: [{ id: "d2", at: { mm: 60 } }],
        },
        { kind: "split", axis: "x", children: [cell("c2"), cell("c5")], dividers: [{ id: "d4", at: { mm: 40 } }] },
      ],
      dividers: [{ id: "d1", at: { mm: 60 } }],
    };
    d.layout = mergeCells(d.layout, ["c1", "c4", "c2"], 1.6);
    d.layout = setSegmentOffset(d.layout, "d1", ["c1", "c5"], -3);
    expect(layoutOf(d).problems).toEqual([]);
    d.layout = removeDivider(d.layout, "d5", 1.6);
    const l = layoutOf(d);
    expect(l.problems).toEqual([]);
    expect(l.segments.find((x) => x.dividerId === "d1" && x.cells.join("|") === "c1|c5")?.offset).toBe(-3);
  });

  it("survives saving and loading", () => {
    const d = tee();
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    const back = loadDesign(serializeDesign(d));
    expect(back.layout).toEqual(d.layout);
  });
});

describe("which compartments can merge (#182)", () => {
  it("side by side across a wall yes, corner to corner no", () => {
    const d = grid();
    expect(canMerge(d, ["c1", "c2"])).toBe(true);
    expect(canMerge(d, ["c1", "c3", "c4"])).toBe(true);
    expect(canMerge(d, ["c1", "c4"])).toBe(false);
  });

  it("agrees with the merged layout where a jog stands between them", () => {
    // d1 front to back; its back stretch (c3|c4) moved 10 mm right: a jog at the crossing.
    const d = grid();
    d.layout = setSegmentOffset(d.layout, "d1", ["c3", "c4"], 10);
    expect(layoutOf(d).problems).toEqual([]);
    // c2 and c3 meet only at the jog's corner, with d3 between them: no merge, as the layout says.
    expect(canMerge(d, ["c2", "c3"])).toBe(false);
    expect(layoutOf({ ...d, layout: mergeCells(d.layout, ["c2", "c3"], 1.6) }).problems.join()).toMatch(/doesn't touch/);
    // Across the moved stretch itself they still merge.
    expect(canMerge(d, ["c3", "c4"])).toBe(true);
    expect(canMerge(d, ["c1", "c2", "c3"])).toBe(true);
  });
});

describe("shift-click selection (#182)", () => {
  it("adds compartments, takes them out, and falls back to one or none", async () => {
    const { toggleCell, selectedCells } = await import("../src/app/plan.js");
    let sel = toggleCell({ kind: "cell", id: "c1" }, "c2");
    expect(sel).toEqual({ kind: "cell", id: "c1", cells: ["c1", "c2"] });
    sel = toggleCell(sel, "c3");
    expect(selectedCells(sel)).toEqual(["c1", "c2", "c3"]);
    sel = toggleCell(toggleCell(sel, "c1"), "c3");
    expect(sel).toEqual({ kind: "cell", id: "c2" });
    expect(toggleCell(sel, "c2")).toBeNull();
    expect(toggleCell({ kind: "divider", id: "d1" }, "c2")).toBeNull();
  });
});

describe("resizing beside a merged compartment (#182)", () => {
  it("keeps each merged-in cell at 5 mm and hatches the compartment", async () => {
    const { sizeAxis } = await import("../src/app/resize.js");
    const d = tee();
    d.layout = mergeCells(d.layout, ["c1", "c2"], 1.6);
    const raw = layoutOf(d);
    // c3's left wall is d2; moving it left squeezes c2, merged into c1 (100 mm wide).
    const row = sizeAxis(d.layout, raw, raw.compartments, "c3", "x", 0);
    const w = row!.walls[0];
    expect("stop" in w).toBe(false);
    if ("stop" in w) return;
    const c3 = raw.compartments.find((c) => c.id === "c3")!.w;
    expect(w.max).toBeCloseTo(c3 + 100 - 5, 6);
    expect(w.resizes).toEqual(["c1"]);
  });
});
