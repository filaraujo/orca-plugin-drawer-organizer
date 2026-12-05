import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, splitCell, type Design } from "../src/core/index.js";
import { allOrNone, exportSummary, MINI_PLAN, miniPlan, toggleTile } from "../src/app/exportpop.js";
import { CELL_PALETTE } from "../src/app/cellcolors.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

const four = ["r1c1", "r1c2", "r2c1", "r2c2"];

describe("exportSummary: what the export popover says", () => {
  it("all tiles + map: 'Export all tiles', 5 files", () => {
    const s = exportSummary({ tiles: four, picked: null, map: true, json: false });
    expect(s.title).toBe("Export all tiles");
    expect(s.files).toBe(5);
    expect(s.button).toBe("Export 5 files");
  });

  it("some tiles: 'Export 2 of 4 tiles', counts the design file", () => {
    const s = exportSummary({ tiles: four, picked: new Set(["r1c2", "r2c2"]), map: false, json: true });
    expect(s.title).toBe("Export 2 of 4 tiles");
    expect(s.button).toBe("Export 3 files");
  });

  it("one-tile design: 'Export', no map file, '1 file'", () => {
    const s = exportSummary({ tiles: ["c1"], picked: null, map: true, json: false });
    expect(s.title).toBe("Export");
    expect(s.button).toBe("Export 1 file");
  });

  it("nothing on: 0 files, disabled", () => {
    const s = exportSummary({ tiles: four, picked: new Set(), map: false, json: false });
    expect(s.files).toBe(0);
    expect(s.disabled).toBe(true);
  });
});

describe("picking tiles", () => {
  it("clicking a tile leaves it out, clicking again puts it back", () => {
    const off = toggleTile(four, null, "r1c2");
    expect([...off]).toEqual(["r1c1", "r2c1", "r2c2"]);
    expect([...toggleTile(four, off, "r1c2")].sort()).toEqual([...four].sort());
  });

  it("All/None: 'None' when all are on (turns all off), 'All' otherwise (turns all on)", () => {
    const none = allOrNone(four, null);
    expect(none.label).toBe("None");
    expect(exportSummary({ tiles: four, picked: none.next, map: false, json: false }).files).toBe(0);
    const all = allOrNone(four, new Set(["r1c1"]));
    expect(all.label).toBe("All");
    expect(exportSummary({ tiles: four, picked: all.next, map: false, json: false }).title).toBe("Export all tiles");
    // All picked one by one also reads None.
    expect(allOrNone(four, new Set(four)).label).toBe("None");
  });
});

describe("miniPlan: the drawer with each tile as its own piece", () => {
  // Drawer 400 × 200 on a 256 bed: a seam splits it into two tiles side by side.
  const wide = (): Design => plainDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });

  it("one piece per tile, in tile order, 4 px apart, about 260 px wide", () => {
    const d = wide();
    const r = generate(d);
    const m = miniPlan(d, r);
    expect(m.tiles.map((t) => t.id)).toEqual(r.tiles.map((t) => t.id));
    const [a, b] = [...m.tiles].sort((p, q) => p.x - q.x);
    // Outlines straddle the piece edge.
    expect(b.x - (a.x + a.w) - MINI_PLAN.stroke).toBeCloseTo(4, 1);
    expect(m.w).toBeLessThanOrEqual(MINI_PLAN.w);
    expect(m.w).toBeGreaterThan(250);
  });

  it("one compartment across four tiles: its one colour on each, no tint per tile (#100)", () => {
    const d = plainDesign("t", { w: 400, d: 400, h: 30 }, { w: 256, d: 256 });
    const m = miniPlan(d, generate(d));
    expect(m.tiles).toHaveLength(4);
    for (const t of m.tiles) expect(t.cells.map((c) => c.id)).toEqual(["c1"]);
    expect(new Set(m.tiles.flatMap((t) => t.cells.map((c) => c.fill)))).toEqual(new Set([CELL_PALETTE[0].tint]));
  });

  it("neighbouring compartments differ, each one colour on every tile it spans", () => {
    const d = plainDesign("t", { w: 400, d: 400, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 200 }]);
    const parts = miniPlan(d, generate(d)).tiles.flatMap((t) => t.cells);
    const by = (id: string) => [...new Set(parts.filter((c) => c.id === id).map((c) => c.fill))];
    expect(parts.filter((c) => c.id === "c1").length).toBeGreaterThan(1);
    expect(by("c1")).toHaveLength(1);
    expect(by("c2")).toHaveLength(1);
    expect(by("c1")[0]).not.toBe(by("c2")[0]);
  });

  it("a divider is drawn on the tile it sits in only, in that piece's own coordinates", () => {
    const d = plainDesign("t", { w: 200, d: 150, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    const m = miniPlan(d, generate(d));
    expect(m.tiles).toHaveLength(1);
    const [t] = m.tiles;
    expect(t.lines).toHaveLength(1);
    const [l] = t.lines;
    // A front-to-back line about the middle of the piece, wall to wall.
    expect(l.x1).toBe(l.x2);
    expect(l.x1 / t.w).toBeGreaterThan(0.4);
    expect(l.x1 / t.w).toBeLessThan(0.6);
    // From wall to wall (walls are a few px thick at this scale).
    expect(Math.min(l.y1, l.y2)).toBeLessThan(4);
    expect(Math.max(l.y1, l.y2)).toBeGreaterThan(t.h - 4);
  });
});
