import { beforeAll, describe, expect, it } from "vitest";
import { equalParts, generate, initGeometry, newDesign, splitCell, type Design } from "../src/core/index.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

// Defaults: clearance 1 / 1.5 / 2, wall 1.6, floor 1.2, corner 3, bed margin 5, tile gap 0.2.
const T = 1.6;
const G = 0.2;
const make = (drawer: Design["drawer"], bed: Design["bed"]) => newDesign("t", drawer, bed);
const round = (v: number) => +v.toFixed(2);
const box = (stl: ReturnType<typeof readStl>) => [0, 1, 2].map((k) => round(stl.bbox.max[k] - stl.bbox.min[k]));

describe("tiles: splitting to the bed", () => {
  it("keeps a tray that fits the bed as one tile", () => {
    const { tiles, seams, warnings } = generate(make({ w: 200, d: 150, h: 40 }, { w: 256, d: 256 }));
    expect(tiles.map((t) => t.id)).toEqual(["r1c1"]);
    expect(seams).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it("splits on a full-length divider into two tiles with a doubled wall and a gap", () => {
    // Insert 398×197×38; usable bed 246. Divider d1 centred at x = 1.6 + 190 + 0.8 = 192.4.
    const d = make({ w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    const { tiles, seams, warnings, layout } = generate(d);

    expect(warnings).toEqual([]);
    expect(seams).toEqual([{ dividerId: "d1", axis: "x", position: 192.4, kind: "divider", manual: false }]);
    expect(tiles.map((t) => [t.id, t.rotated, round(t.footprint.x), round(t.footprint.w), round(t.footprint.d)])).toEqual([
      ["r1c1", false, 0, 192.3, 197],
      ["r1c2", false, 192.5, 205.5, 197],
    ]);

    const [left, right] = tiles.map((t) => readStl(t.stl));
    expect(left.closed && right.closed).toBe(true);
    expect(box(left)).toEqual([192.3, 197, 38]);
    expect(box(right)).toEqual([205.5, 197, 38]);

    // Volume: tray without the divider, plus two full seam walls, minus the gap cut through floor and outer walls.
    const rr = (w: number, dd: number, r: number) => w * dd - (4 - Math.PI) * r * r;
    const shell = rr(398, 197, 3) * 38 - rr(394.8, 193.8, 1.4) * 36.8;
    const seamWalls = 2 * T * 193.8 * 36.8;
    const gapCut = G * (197 * 1.2 + 2 * T * 36.8);
    expect((left.volume + right.volume) / (shell + seamWalls - gapCut)).toBeCloseTo(1, 3);

    // Compartments beside the seam shrink by (t + g) / 2 each.
    expect(layout.compartments.map((c) => round(c.w))).toEqual([189.1, 202.3]);
  });

  it("rotates a tile that only fits the bed turned 90°", () => {
    // Insert 180×280; usable bed 290×190 → fits only rotated.
    const { tiles } = generate(make({ w: 182, d: 283, h: 30 }, { w: 300, d: 200 }));
    expect(tiles).toHaveLength(1);
    expect(tiles[0].rotated).toBe(true);
    expect(tiles[0].footprint).toMatchObject({ w: 180, d: 280 });
    expect(box(readStl(tiles[0].stl))).toEqual([280, 180, 28]);
  });

  it("uses the fewest tiles when there are many dividers to choose from", () => {
    // Insert 598 wide; six equal columns; usable bed 246 → 3 tiles of two columns each.
    const d = make({ w: 600, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(6));
    const { tiles, seams, warnings } = generate(d);
    expect(warnings).toEqual([]);
    expect(tiles).toHaveLength(3);
    expect(seams).toHaveLength(2);
    for (const t of tiles) {
      expect(Math.max(t.footprint.w, t.footprint.d)).toBeLessThanOrEqual(246);
      expect(readStl(t.stl).closed).toBe(true);
    }
  });

  it("only cuts on dividers that span the whole piece, and warns about a piece that can't be cut", () => {
    // Front/back divider d1 at y = 97.4; only the front half has a left|right divider (d2).
    const d = make({ w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    const { tiles, seams, warnings } = generate(d);

    expect(seams.map((s) => [s.dividerId, s.axis, s.position])).toEqual([
      ["d1", "y", 97.4],
      ["d2", "x", 192.4],
    ]);
    // d2 does not reach the back half, so the back stays one (oversized) tile.
    expect(tiles.map((t) => [t.id, round(t.footprint.y), round(t.footprint.w), round(t.footprint.d)])).toEqual([
      ["r1c1", 0, 192.3, 97.3],
      ["r1c2", 0, 205.5, 97.3],
      ["r2c1", 97.5, 398, 99.5],
    ]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "tileTooLarge", tileId: "r2c1" })]);
  });

  it("warns when the tray is too big and has no dividers to split on", () => {
    const { tiles, warnings } = generate(make({ w: 400, d: 200, h: 30 }, { w: 256, d: 256 }));
    expect(tiles).toHaveLength(1);
    expect(warnings).toEqual([expect.objectContaining({ kind: "tileTooLarge", tileId: "r1c1" })]);
  });

  it("is deterministic", () => {
    const d = make({ w: 600, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(6));
    const a = generate(d).tiles.map((t) => Buffer.from(t.stl).toString("base64"));
    const b = generate(structuredClone(d)).tiles.map((t) => Buffer.from(t.stl).toString("base64"));
    expect(a).toEqual(b);
  });
});
