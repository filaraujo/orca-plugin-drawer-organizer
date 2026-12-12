// Opening an older version's file (#278): what this version no longer makes is stripped, no geometry
// searched; a tree's gaps make it a free root. `openDesign` says when it simplified anything.
import { describe, expect, it } from "vitest";
import { isFree, layoutOf, newDesign, openDesign, serializeDesign, splitCell, type Design } from "../src/core/index.js";
import { sanitizeLayout } from "../src/core/persist.js";

// Drawer 240 × 180: a 2 × 2. c1 front left, c3 front right, c2 back left, c4 back right; d1 the row wall, d2 and d3 the column walls.
const grid = (): Design => {
  const d = newDesign("t", { w: 240, d: 180, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "y", [{ ratio: 0.5 }]);
  d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 0.5 }]);
  d.layout = splitCell(d.layout, "c2", "x", [{ ratio: 0.5 }]);
  return d;
};

/** The grid's layout as an older version stored it, every field this one no longer reads on it. */
const legacy = () => ({
  kind: "split",
  axis: "y",
  children: [
    { kind: "split", axis: "x", children: [{ kind: "cell", id: "c1" }, { kind: "cell", id: "c3", into: "c1" }], dividers: [{ id: "d2", at: { ratio: 0.5 }, lock: true }] },
    {
      kind: "split",
      axis: "x",
      children: [{ kind: "cell", id: "c2" }, { kind: "cell", id: "c4" }],
      dividers: [{ id: "d3", at: { ratio: 0.5 }, parts: [{ cells: ["c2", "c4"], height: 20 }] }],
    },
  ],
  dividers: [{ id: "d1", at: { ratio: 0.5 }, segments: [{ cells: ["c1", "c2"], offset: 10 }], links: [["d2", "d3"]], cuts: [["d2", "d3"]] }],
});

/** An older version's file of design `d` with layout `layout`, at `schemaVersion`. */
const file = (d: Design, layout: unknown, schemaVersion = 2) => JSON.stringify({ ...JSON.parse(serializeDesign(d)), layout, schemaVersion });

describe("opening an older version's file (#278)", () => {
  it("strips each field this version no longer reads", () => {
    const fields = ["segments", "links", "cuts", "parts", "lock", "into"];
    const { layout, simplified } = sanitizeLayout(legacy());
    expect(simplified).toBe(true);
    for (const f of fields) expect(JSON.stringify(layout), f).not.toContain(`"${f}"`);
    // One field at a time is enough to say so.
    for (const f of fields) {
      const one = legacy();
      const strip = (n: any): void => {
        for (const v of n.dividers ?? []) for (const k of fields) if (k !== f) delete v[k];
        for (const c of n.children ?? []) if (c.kind === "cell" && f !== "into") delete c.into;
        (n.children ?? []).forEach(strip);
      };
      strip(one);
      expect(sanitizeLayout(one).simplified, f).toBe(true);
    }
  });

  it("opens a v2 file holding all of them with no problems, simplified", () => {
    const d = grid();
    const { design, simplified } = openDesign(file(d, legacy()));
    expect(simplified).toBe(true);
    expect(layoutOf(design).problems).toEqual([]);
    // Walls in line where they stood, the merge undone: the grid's compartments, each its own.
    const boxes = (x: Design) => layoutOf(x).compartments.map((c) => [c.id, c.x, c.y, c.w, c.d]);
    expect(boxes(design)).toEqual(boxes(d));
  });

  it("opens a current design unchanged, not simplified", () => {
    const d = grid();
    const { design, simplified } = openDesign(serializeDesign(d));
    expect(simplified).toBe(false);
    expect(design).toEqual(d);
  });

  it("opens a tree's gap as a free root, every compartment and the gap where they were", () => {
    const d = newDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    const l = splitCell(d.layout, "c1", "x", [{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
    const tree = l.kind === "split" ? { ...l, children: l.children.map((c) => (c.kind === "cell" && c.id === "c2" ? { ...c, empty: true as const } : c)) } : l;
    const was = layoutOf({ ...d, layout: tree });
    const { design, simplified } = openDesign(file(d, tree));
    expect(simplified).toBe(true);
    expect(isFree(design.layout)).toBe(true);
    const after = layoutOf(design);
    expect(after.problems).toEqual([]);
    const full = (cs: typeof was.compartments) => cs.filter((c) => !c.empty).map((c) => [c.id, c.x, c.y, c.w, c.d].map((v) => (typeof v === "number" ? +v.toFixed(6) : v)));
    expect(full(after.compartments)).toEqual(full(was.compartments));
    expect(after.compartments.filter((c) => c.empty)).toHaveLength(1);
  });

  it("keeps a free root's gaps as they are", () => {
    const d = newDesign("t", { w: 306, d: 206, h: 50 }, { w: 500, d: 500 });
    const l = splitCell(d.layout, "c1", "x", [{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
    const tree = l.kind === "split" ? { ...l, children: l.children.map((c) => (c.kind === "cell" && c.id === "c2" ? { ...c, empty: true as const } : c)) } : l;
    const free = openDesign(file(d, tree)).design;
    const again = openDesign(serializeDesign(free));
    expect(again.simplified).toBe(false);
    expect(again.design.layout).toEqual(free.layout);
  });

  it("opens files of every schema version", () => {
    const d = grid();
    for (const version of [1, 2, 3]) {
      const plain = openDesign(file(d, d.layout, version));
      expect(plain.simplified, `v${version}`).toBe(false);
      expect(plain.design.layout).toEqual(d.layout);
      const older = openDesign(file(d, legacy(), version));
      expect(older.simplified, `v${version}`).toBe(true);
      expect(layoutOf(older.design).problems, `v${version}`).toEqual([]);
    }
  });
});
