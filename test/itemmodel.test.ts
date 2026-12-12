import { describe, expect, it } from "vitest";
import { cellsOf, isoView, itemModel } from "../src/app/itemModel.js";

const C = Math.cos(Math.PI / 6); // 0.866: x and y run 30° below the horizontal

describe("isoView", () => {
  it("fits a cube's drawing into the box, touching it on the tighter side", () => {
    // 100 mm cube: drawing is 2·100·C wide and 2·100·0.5 + 100 tall at scale 1.
    const v = isoView({ w: 100, d: 100, h: 100 }, { w: 56, h: 38 });
    expect(v.scale).toBeCloseTo(38 / 200, 6); // height binds (200 tall vs 173 wide)
    expect(v.height).toBeCloseTo(38, 6);
    expect(v.width).toBeCloseTo(200 * C * (38 / 200), 6);
  });

  it("lets the width bind for a long, low box", () => {
    const v = isoView({ w: 400, d: 100, h: 20 }, { w: 56, h: 38 });
    expect(v.width).toBeCloseTo(56, 6);
    expect(v.height).toBeLessThan(38);
  });

  it("looks from the front right: front-left leftmost, back-right rightmost, front-right floor lowest", () => {
    // Insert coordinates: y = 0 is the front.
    const v = isoView({ w: 200, d: 100, h: 50 }, { w: 1000, h: 1000 });
    expect(v.at(0, 0, 0)[0]).toBeCloseTo(0, 6);
    expect(v.at(200, 100, 0)[0]).toBeCloseTo(v.width, 6);
    expect(v.at(0, 100, 50)[1]).toBeCloseTo(0, 6); // back-left top corner
    expect(v.at(200, 0, 0)[1]).toBeCloseTo(v.height, 6);
    // the front-left floor corner sits the tile's width (at 30°) above the bottom
    expect(v.at(0, 0, 0)[1]).toBeCloseTo(v.height - 200 * 0.5 * v.scale, 6);
  });

  it("raises a point by its height times the scale", () => {
    const v = isoView({ w: 100, d: 100, h: 100 }, { w: 56, h: 38 });
    const [x0, y0] = v.at(30, 40, 0);
    const [x1, y1] = v.at(30, 40, 60);
    expect(x1).toBeCloseTo(x0, 9);
    expect(y0 - y1).toBeCloseTo(60 * v.scale, 9);
  });
});

describe("itemModel", () => {
  const box = { w: 56, h: 38 };
  const size = (svg: string) => {
    const m = svg.match(/^<svg[^>]* width="([\d.]+)" height="([\d.]+)"/);
    if (!m) throw new Error("no size");
    return [Number(m[1]), Number(m[2])];
  };

  it("fits a tile's model into the box", () => {
    const svg = itemModel({ kind: "tray", w: 448, d: 248, h: 70, colors: TILE, dividers: [] }, box);
    const [w, h] = size(svg);
    expect(w).toBeLessThanOrEqual(56);
    expect(h).toBeLessThanOrEqual(38);
    expect(Math.max(w / 56, h / 38)).toBeCloseTo(1, 1);
  });

  it("fits a divider plate into the box", () => {
    const [w, h] = size(itemModel({ kind: "plate", length: 224, h: 60, colors: TILE }, box));
    expect(w).toBeLessThanOrEqual(56);
    expect(h).toBeLessThanOrEqual(38);
  });

  it("draws one more shape per divider inside the tile, none for one outside it", () => {
    const shapes = (svg: string) => svg.split("<polygon").length - 1;
    const base = { kind: "tray" as const, w: 200, d: 100, h: 50, colors: TILE };
    const empty = shapes(itemModel({ ...base, dividers: [] }, box));
    const inside = { x: 99, y: 0, w: 2, d: 100, h: 50, axis: "x" as const };
    const outside = { x: 300, y: 0, w: 2, d: 100, h: 50, axis: "x" as const };
    expect(shapes(itemModel({ ...base, dividers: [inside] }, box))).toBeGreaterThan(empty);
    expect(shapes(itemModel({ ...base, dividers: [outside] }, box))).toBe(empty);
  });
});

const TILE = { floor: "#E8F1FF", top: "#2A3038", side: "#B4BFCC" };

describe("the model's grid", () => {
  it("snaps each line against the last one kept, so a chain of near values keeps its far end", () => {
    const { xs } = cellsOf([{ x: 0, y: 0, w: 2, d: 2 }], [1, 1.0008, 1.0016, 1.0024]);
    expect(xs).toEqual([0, 1, 1.0016, 2]);
  });
});
