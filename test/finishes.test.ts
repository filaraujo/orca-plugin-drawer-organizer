import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { generate, initGeometry, innerRegion, loadDesign, setDividerHeight, setNotch, setSeam, splitCell, type Design } from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150×50 → insert 198×147×48; wall 1.6, floor 1.2. Square corners so the
// expected volumes are simple: inner pocket 194.8 × 143.8.
const W = 198;
const D = 147;
const WALL = 1.6;
const INNER = 2 * (W - 2 * WALL + D - 2 * WALL);
const OUTER = 2 * (W + D);

/** A concave quarter circle of radius r per mm of edge (the corner square less the quarter disc). */
const COVE = (r: number) => r * r * (1 - Math.PI / 4);
/** Where two coves meet at a square inside corner they overlap by this much. */
const COVE_CORNER = (r: number) => r ** 3 * (5 / 3 - Math.PI / 2);

function tray(): Design {
  const d = plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.cornerRadius = 0;
  return d;
}

/** Total volume of the tiles, each checked to be a clean closed mesh. */
const volume = (d: Design) => {
  const stls = generate(d).tiles.map((t) => readStl(t.stl));
  expect(stls.every((s) => s.closed)).toBe(true);
  expect(stls.map((s) => s.nearDuplicates)).toEqual(stls.map(() => 0));
  return stls.reduce((a, s) => a + s.volume, 0);
};
const close = (actual: number, expected: number, tolerance = 0.03) =>
  expect(Math.abs(actual / expected - 1)).toBeLessThan(tolerance);

describe("scoop fillet", () => {
  it("fills every floor/wall junction of a tray with a cove", () => {
    const d = tray();
    const plain = volume(d);
    d.scoop = 4;
    close(volume(d) - plain, INNER * COVE(4) - 4 * COVE_CORNER(4));
  });

  it("runs along every divider, both walls of a seam divider included", () => {
    // 400 wide: two tiles; d1 carries the seam, d2 butts it on the right.
    const d = plainDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.cornerRadius = 0;
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 90 }]);
    const plain = volume(d);
    d.scoop = 3;
    const r = generate(d);
    expect(r.tiles.length).toBe(2);
    expect(r.layout.dividers.find((v) => v.id === "d1")!.seam).toBe(true);
    // Each compartment (its faces as built, seam walls included) gets a cove all round.
    const expected = r.layout.compartments.reduce((a, c) => a + 2 * (c.w + c.d) * COVE(3) - 4 * COVE_CORNER(3), 0);
    close(volume(d) - plain, expected);
  });

  it("follows rounded tray corners, junction finishes and finger notches with a clean mesh", () => {
    const d = plainDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 90 }]);
    d.layout = setNotch(d.layout, "d2", { width: 30, depthRatio: 0.9 });
    d.junction = { style: "round", size: 4 };
    const plain = volume(d);
    d.scoop = 3;
    expect(volume(d)).toBeGreaterThan(plain);
  });

  it("off adds nothing", () => {
    const d = tray();
    const plain = volume(d);
    d.scoop = 0;
    expect(volume(d)).toBeCloseTo(plain, 6);
  });

  it("rejects a negative radius or one that reaches the rim", () => {
    const d = tray();
    d.scoop = -1;
    expect(() => generate(d)).toThrow(/scoop/);
    d.scoop = 47;
    expect(() => generate(d)).toThrow(/scoop/);
  });

  it("rejects a radius that reaches the top of a divider", () => {
    const d = tray();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setDividerHeight(d.layout, "d1", 5);
    d.scoop = 4;
    expect(() => generate(d)).toThrow(/scoop 4 mm reaches the top of divider d1/);
    d.scoop = 3;
    expect(() => generate(d)).not.toThrow();
  });
});

const CHAMFER = (s: number) => (s * s) / 2;
const EDGE = { chamfer: CHAMFER, round: COVE };
const STYLES = ["chamfer", "round"] as const;

describe("top edge finish", () => {
  it.each(STYLES)("a %s takes the inside and outside top edges off the outer walls", (style) => {
    const d = tray();
    const plain = volume(d);
    d.topEdge = { style, size: 0.8 };
    close(plain - volume(d), (INNER + OUTER) * EDGE[style](0.8), 0.05);
  });

  it.each(STYLES)("a %s finishes both top edges of a lower divider, not the walls it meets", (style) => {
    // d1 across the tray at 20 mm (below the 48 mm rim): 143.8 mm long.
    const d = tray();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setDividerHeight(d.layout, "d1", 20);
    const plain = volume(d);
    d.topEdge = { style, size: 0.6 };
    close(plain - volume(d), (INNER + OUTER + 2 * 143.8) * EDGE[style](0.6), 0.05);
  });

  // Every top edge stands at the rim here, so the edges finished are the outside of the
  // tray and every compartment's rim: walls back to back at a seam meet square (#304).
  const rims = (d: Design) => OUTER + generate(d).layout.compartments.filter((c) => !c.empty).reduce((a, c) => a + 2 * (c.w + c.d), 0);

  it.each([
    ["full", "chamfer", 0.6],
    ["full", "round", 0.6],
    ["half", "chamfer", 0.4],
  ] as const)("leaves the walls back to back at a %s seam square on top, and a T into them: %s", (seamWall, style, size) => {
    // d1 a Split seam at x = 90; d2 across the right compartment butts the seam in a T.
    const d = tray();
    d.seamWall = seamWall;
    d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 90 }]), "d1", "on");
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 70 }]);
    const plain = volume(d);
    d.topEdge = { style, size };
    close(plain - volume(d), rims(d) * EDGE[style](size), 0.05);
  });

  it.each(STYLES)("leaves the walls of two pieces back to back square on top: %s", (style) => {
    const d = tray();
    const r = innerRegion(d);
    d.layout = {
      kind: "split",
      axis: "x",
      children: [
        { kind: "cell", id: "cA" },
        { kind: "cell", id: "cB" },
      ],
      dividers: [],
      free: [
        { x0: r.x, y0: r.y, x1: r.x + 90, y1: r.y + r.d },
        { x0: r.x + 90, y0: r.y, x1: r.x + r.w, y1: r.y + r.d },
      ],
    };
    expect(generate(d).tiles.length).toBe(2);
    const plain = volume(d);
    d.topEdge = { style, size: 0.6 };
    close(plain - volume(d), rims(d) * EDGE[style](0.6), 0.05);
  });

  it.each([
    ["chamfer", "off"],
    ["round", "off"],
    ["chamfer", "on"],
  ] as const)("a %s finishes a notch's edges on the faces open to air, seam %s", (style, seam) => {
    // d1 across the tray at 20 mm, a U notch 20 wide and 15 deep: its edge on each face runs
    // 2 × 5 mm down the sides and a half circle of radius 10 round the bottom, where the top
    // edge loses the 20 mm it spans. A seam's walls back to back across its gap stay square.
    const d = tray();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(setDividerHeight(d.layout, "d1", 20), "d1", seam);
    const removed = (notched: boolean) => {
      const n = { ...d, layout: notched ? setNotch(d.layout, "d1", { width: 20, depthRatio: 0.75, shape: "u", lip: 0 }) : d.layout };
      const plain = volume({ ...n, topEdge: { style: "none", size: 0 } });
      return plain - volume({ ...n, topEdge: { style, size: 0.6 } });
    };
    close(removed(true) - removed(false), 2 * (10 + 10 * Math.PI - 20) * EDGE[style](0.6), 0.15);
  });

  it("keeps every tile manifold with seams, notches, junctions and a scoop", () => {
    const d = plainDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 90 }]);
    d.layout = setNotch(d.layout, "d2", { width: 30 });
    d.layout = setDividerHeight(d.layout, "d2", 25);
    d.junction = { style: "round", size: 4 };
    d.scoop = 3;
    const plain = volume(d);
    d.topEdge = { style: "round", size: 0.8 };
    expect(volume(d)).toBeLessThan(plain);
  });

  // A big scoop puts extra vertices on the rounded inside corners; the two slices at
  // a divider height then differ by float noise, and a sliver cut pinched the wall open.
  it.each(["round", "chamfer"] as const)("keeps rounded inside corners closed under a big scoop: %s", (style) => {
    const d = loadDesign(TEMPLATES.find((t) => t.name === "Cutlery tray")!.text);
    d.scoop = 8;
    d.topEdge = { style, size: 0.8 };
    volume(d);
  });

  it("leaves a tile with no divider on it whole", () => {
    // One divider near the left edge; the forced seams' tiles to its right hold only floor
    // and outer walls, so nothing ends at the divider height there.
    const d = plainDesign("t", { w: 406, d: 307, h: 50 }, { w: 180, d: 180 });
    d.dividerDrop = 5;
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 30 }]);
    d.topEdge = { style: "round", size: 0.8 };
    const tiles = generate(d).tiles.map((t) => readStl(t.stl));
    expect(tiles.length).toBeGreaterThan(2);
    expect(tiles.map((s) => s.triangles > 0 && s.closed)).toEqual(tiles.map(() => true));
  });

  it("none takes nothing off", () => {
    const d = tray();
    const plain = volume(d);
    d.topEdge = { style: "none", size: 0.8 };
    expect(volume(d)).toBeCloseTo(plain, 6);
  });

  it("rejects an unknown style or a size over half the wall", () => {
    const d = tray();
    d.topEdge = { style: "bevel" as "none", size: 0.5 };
    expect(() => generate(d)).toThrow(/topEdge.style/);
    d.topEdge = { style: "round", size: 0.9 };
    expect(() => generate(d)).toThrow(/topEdge.size/);
  });
});
