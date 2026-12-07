import { describe, expect, it } from "vitest";
import { canRemoveDivider, equalParts, layoutOf, removeDivider, splitCell, type Design } from "../src/core/index.js";
import { CELL_PALETTE, areNeighbours, cellAt, compartmentColors, slotColor } from "../src/app/cellcolors.js";
import { tileColors } from "../src/app/tiles.js";
import { plainDesign } from "./fixtures.js";

// Compartments (fully enclosed spaces) get colours; tiles never do (#100, #105).
const design = (): Design => plainDesign("t", { w: 300, d: 200, h: 30 }, { w: 256, d: 256 });
const colors = (d: Design) => compartmentColors(layoutOf(d).compartments, d.wall);

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const dist = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
/** OKLab distance: how far apart two colours look (#120). */
const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const oklab = (hex: string) => {
  const [r, g, b] = rgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const seen = (a: string, b: string) => Math.hypot(...oklab(a).map((v, i) => v - oklab(b)[i]));
const chroma = (hex: string) => Math.max(...rgb(hex)) - Math.min(...rgb(hex));
const slots = Array.from({ length: 40 }, (_, s) => slotColor(s));
const tileSet = Array.from({ length: 8 }, (_, i) => tileColors(i));

describe("compartment palette (#112)", () => {
  it("shares no colour with the tile palette, and the same role sits clearly apart", () => {
    const tileHexes = new Set(tileSet.flatMap((t) => [t.dot, t.solid]));
    for (const c of slots) {
      expect(tileHexes.has(c.tint), c.tint).toBe(false);
      expect(tileHexes.has(c.solid), c.solid).toBe(false);
    }
    for (const c of CELL_PALETTE)
      for (const t of tileSet) {
        expect(dist(c.solid, t.solid), `${c.solid} vs ${t.solid}`).toBeGreaterThanOrEqual(20);
      }
  });

  it("compartment N and tile N are far apart (c1 is not blue like tile 1)", () => {
    CELL_PALETTE.forEach((c, k) => {
      const t = tileColors(k);
      expect(dist(c.solid, t.solid), `c${k + 1} ${c.solid} vs tile ${k + 1} ${t.solid}`).toBeGreaterThanOrEqual(40);
    });
  });

  it("the extra colours past the palette sit clearly apart from the palette's", () => {
    for (const x of slots.slice(CELL_PALETTE.length))
      for (const c of CELL_PALETTE) {
        expect(dist(x.tint, c.tint), `${x.tint} vs ${c.tint}`).toBeGreaterThanOrEqual(30);
        expect(dist(x.solid, c.solid), `${x.solid} vs ${c.solid}`).toBeGreaterThanOrEqual(30);
      }
  });

  it("any two palette colours look clearly apart (red and pink did not, #120)", () => {
    CELL_PALETTE.forEach((a, i) =>
      CELL_PALETTE.slice(i + 1).forEach((b) => {
        expect(seen(a.tint, b.tint), `${a.tint} vs ${b.tint}`).toBeGreaterThanOrEqual(0.035);
        expect(seen(a.solid, b.solid), `${a.solid} vs ${b.solid}`).toBeGreaterThanOrEqual(0.07);
      }),
    );
  });

  it("no colour reads as grey", () => {
    for (const c of slots) {
      expect(chroma(c.tint), c.tint).toBeGreaterThanOrEqual(40);
      expect(chroma(c.solid), c.solid).toBeGreaterThanOrEqual(40);
    }
  });

  it("every slot is its own colour", () => {
    expect(new Set(slots.map((c) => c.tint)).size).toBe(slots.length);
    expect(new Set(slots.map((c) => c.solid)).size).toBe(slots.length);
  });
});

describe("areNeighbours", () => {
  const a = { x: 0, y: 0, w: 100, d: 100 };
  it("faces across one divider: neighbours; only touching at a corner or farther apart: not", () => {
    expect(areNeighbours(a, { x: 101.6, y: 20, w: 50, d: 50 }, 1.6)).toBe(true);
    expect(areNeighbours(a, { x: 20, y: 101.6, w: 50, d: 50 }, 1.6)).toBe(true);
    expect(areNeighbours(a, { x: 101.6, y: 101.6, w: 50, d: 50 }, 1.6)).toBe(false);
    expect(areNeighbours(a, { x: 120, y: 0, w: 50, d: 50 }, 1.6)).toBe(false);
  });
});

describe("compartmentColors", () => {
  it("one compartment: the first colour", () => {
    expect([...colors(design()).values()]).toEqual([CELL_PALETTE[0]]);
  });

  it("every compartment differs from its neighbours", () => {
    const d = design();
    let layout = splitCell(d.layout, "c1", "x", equalParts(3));
    layout = splitCell(layout, "c1", "y", equalParts(2));
    layout = splitCell(layout, "c3", "y", equalParts(3));
    d.layout = layout;
    const cells = layoutOf(d).compartments;
    const c = colors(d);
    expect(c.size).toBe(cells.length);
    for (const a of cells)
      for (const b of cells) if (a !== b && areNeighbours(a, b, d.wall)) expect(c.get(a.id), `${a.id} vs ${b.id}`).not.toBe(c.get(b.id));
  });

  it("a split keeps the other compartments' colours; the new compartment gets a new one", () => {
    const d = design();
    d.layout = splitCell(d.layout, "c1", "x", equalParts(2));
    const before = colors(d);
    d.layout = splitCell(d.layout, "c2", "y", equalParts(2));
    const after = colors(d);
    expect(after.get("c1")).toBe(before.get("c1"));
    expect(after.get("c2")).toBe(before.get("c2"));
    expect(after.get("c3")).not.toBe(after.get("c2"));
    expect(after.get("c3")).not.toBe(after.get("c1"));
  });
});

describe("compartmentColors, many neighbours (#112)", () => {
  it("a compartment facing more compartments than the palette has colours still matches none of them", () => {
    const n = CELL_PALETTE.length + 3;
    const left = Array.from({ length: n }, (_, k) => ({ id: `c${k + 1}`, x: 0, y: k * 11.6, w: 50, d: 10 }));
    const right = { id: `c${n + 1}`, x: 51.6, y: 0, w: 50, d: n * 11.6 };
    const cells = [...left, right];
    const c = compartmentColors(cells, 1.6);
    for (const l of left) expect(c.get(right.id), l.id).not.toBe(c.get(l.id));
    for (let k = 1; k < n; k++) expect(c.get(left[k].id)).not.toBe(c.get(left[k - 1].id));
  });
});

describe("compartmentColors through merges (#112)", () => {
  it("in a 4 × 3 grid, removing any divider keeps every remaining compartment's colour", () => {
    const d: Design = plainDesign("t", { w: 500, d: 400, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(4));
    for (const id of layoutOf(d).compartments.map((c) => c.id)) d.layout = splitCell(d.layout, id, "y", equalParts(3));
    const before = colors(d);
    expect(before.size).toBe(12);
    const removable = layoutOf(d).dividers.filter((v) => canRemoveDivider(d.layout, v.id));
    expect(removable.length).toBeGreaterThan(0);
    for (const v of removable) {
      const after = colors({ ...d, layout: removeDivider(d.layout, v.id) });
      for (const [id, color] of after) expect(color, `${v.id}: ${id}`).toBe(before.get(id));
    }
  });
});

describe("cellAt", () => {
  it("the compartment holding a point, else the nearest", () => {
    const cells = [
      { id: "a", x: 0, y: 0, w: 10, d: 10 },
      { id: "b", x: 12, y: 0, w: 10, d: 10 },
    ];
    expect(cellAt(cells, 5, 5)?.id).toBe("a");
    expect(cellAt(cells, 11.5, 5)?.id).toBe("b");
    expect(cellAt([], 0, 0)).toBeNull();
  });
});
