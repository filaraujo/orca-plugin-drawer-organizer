import { beforeAll, describe, expect, it } from "vitest";
import { equalParts, generate, initGeometry, splitCell, type Design } from "../src/core/index.js";
import { plainDesign } from "./support/designs.js";
import { readStl } from "./support/stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const T = 1.6;
const G = 0.2;
const make = (drawer: Design["drawer"], bed: Design["bed"]) => plainDesign("t", drawer, bed);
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
    const d = make({ w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    const { tiles, seams, warnings, layout } = generate(d);

    expect(warnings).toEqual([]);
    expect(seams).toEqual([{ dividerId: "d1", axis: "x", position: 192.4, kind: "divider", manual: false, span: [0, 197] }]);
    expect(tiles.map((t) => [t.id, t.rotated, round(t.footprint.x), round(t.footprint.w), round(t.footprint.d)])).toEqual([
      ["r1c1", false, 0, 192.3, 197],
      ["r1c2", false, 192.5, 205.5, 197],
    ]);

    const [left, right] = tiles.map((t) => readStl(t.stl));
    expect(left.closed && right.closed).toBe(true);
    expect(box(left)).toEqual([192.3, 197, 38]);
    expect(box(right)).toEqual([205.5, 197, 38]);

    const rr = (w: number, dd: number, r: number) => w * dd - (4 - Math.PI) * r * r;
    const shell = rr(398, 197, 3) * 38 - rr(394.8, 193.8, 1.4) * 36.8;
    const seamWalls = 2 * T * 193.8 * 36.8;
    const gapCut = G * (197 * 1.2 + 2 * T * 36.8);
    expect((left.volume + right.volume) / (shell + seamWalls - gapCut)).toBeCloseTo(1, 3);

    expect(layout.compartments.map((c) => round(c.w))).toEqual([189.1, 202.3]);
  });

  it("rotates a tile that only fits the bed turned 90°", () => {
    const { tiles } = generate(make({ w: 182, d: 283, h: 30 }, { w: 300, d: 200 }));
    expect(tiles).toHaveLength(1);
    expect(tiles[0].rotated).toBe(true);
    expect(tiles[0].footprint).toMatchObject({ w: 180, d: 280 });
    expect(box(readStl(tiles[0].stl))).toEqual([280, 180, 28]);
  });

  it("uses the fewest tiles when there are many dividers to choose from", () => {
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

  it("only cuts on dividers that span the whole piece", () => {
    const d = make({ w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 240 }]);
    const { tiles, seams, warnings } = generate(d);

    expect(warnings).toEqual([]);
    expect(seams.map((s) => [s.dividerId, s.axis, s.position, s.span])).toEqual([
      ["d1", "y", expect.closeTo(97.4, 6), [0, 398]],
      ["d2", "x", 192.4, [0, expect.closeTo(97.4, 6)]],
      ["d3", "x", 242.4, [expect.closeTo(97.4, 6), 197]],
    ]);
    expect(tiles.map((t) => [t.id, round(t.footprint.x), round(t.footprint.y), round(t.footprint.w), round(t.footprint.d)])).toEqual([
      ["r1c1", 0, 0, 192.3, 97.3],
      ["r1c2", 192.5, 0, 205.5, 97.3],
      ["r2c1", 0, 97.5, 242.3, 99.5],
      ["r2c2", 242.5, 97.5, 155.5, 99.5],
    ]);
  });

  it("is deterministic", () => {
    const d = make({ w: 600, d: 200, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(6));
    const a = generate(d).tiles.map((t) => Buffer.from(t.stl).toString("base64"));
    const b = generate(structuredClone(d)).tiles.map((t) => Buffer.from(t.stl).toString("base64"));
    expect(a).toEqual(b);
  });
});
