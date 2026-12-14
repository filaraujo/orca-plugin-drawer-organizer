// Seam walls › Half: each tile's wall at a tile seam is half a wall thick, so the two
// back to back are one wall thick (plus the tile gap), as a plain divider is.
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { sizedWallDelta } from "../src/app/dragstart.js";
import { dividerFootprint } from "../src/app/wallpick.js";
import {
  DEFAULTS,
  DesignError,
  generate,
  initGeometry,
  loadDefaults,
  loadDesign,
  newDesign,
  seamShare,
  seamWallThickness,
  serializeDesign,
  setSeam,
  splitCell,
  validateDesign,
  type Design,
} from "../src/core/index.js";
import { testDesign } from "./fixtures.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

// Insert 198 × 147 × 38 (clearance 1 / 1.5 / 2), wall 1.6, floor 1.2, gap 0.2; d1 a Split seam at x = 92.4.
const seamed = (seamWall: Design["seamWall"]): Design => {
  const d = testDesign("t", { w: 200, d: 150, h: 40 }, { w: 256, d: 256 });
  d.seamWall = seamWall;
  d.junction = { ...d.junction, style: "none" };
  d.layout = setSeam(splitCell(d.layout, "c1", "x", [{ mm: 90 }]), "d1", "on");
  return d;
};

describe("seam walls: half", () => {
  it("defaults to full walls, and older files open with full walls", () => {
    expect(DEFAULTS.seamWall).toBe("full");
    expect(newDesign("t", { w: 200, d: 150, h: 40 }, { w: 256, d: 256 }).seamWall).toBe("full");
    const old = JSON.parse(serializeDesign(seamed("half")));
    delete old.seamWall;
    expect(loadDesign(old).seamWall).toBe("full");
    expect(loadDesign(serializeDesign(seamed("half"))).seamWall).toBe("half");
  });

  it("keeps the user's default, and drops an unknown one", () => {
    expect(loadDefaults({ seamWall: "half" }).seamWall).toBe("half");
    expect(loadDefaults({ seamWall: "thin" }).seamWall).toBe("full");
  });

  it("rejects an unknown seam wall", () => {
    expect(() => validateDesign({ ...seamed("full"), seamWall: "thin" as Design["seamWall"] })).toThrow(/seamWall must be one of full, half/);
  });

  it("each tile's seam wall is half a wall; a compartment beside the seam loses only half the gap", () => {
    for (const [mode, t, share] of [
      ["full", 1.6, 0.9],
      ["half", 0.8, 0.1],
    ] as const) {
      const d = seamed(mode);
      expect(seamWallThickness(d)).toBeCloseTo(t, 9);
      expect(seamShare(d)).toBeCloseTo(share, 9);
      // c1 runs from 1.6 to 91.6 as laid out, c2 from 93.2 to 196.4.
      const [c1, c2] = generate(d).layout.compartments;
      expect(c1.w).toBeCloseTo(90 - share, 6);
      expect(c2.x).toBeCloseTo(93.2 + share, 6);
    }
  });

  it("the two walls back to back with the gap are a divider's thickness and the gap", () => {
    const d = seamed("half");
    const { tiles, layout } = generate(d);
    const [c1, c2] = layout.compartments;
    // Wall face to wall face across the seam: one wall and the tile gap.
    expect(c2.x - (c1.x + c1.w)).toBeCloseTo(1.6 + 0.2, 6);
    // The tiles are the same size as with full walls: only the walls along the seam are thinner.
    const full = generate(seamed("full")).tiles;
    expect(tiles.map((t) => t.footprint)).toEqual(full.map((t) => t.footprint));
    // Each tile loses half a wall along the seam, standing from the floor to the divider's
    // top (33 = 38 − drop 5) over the tray's inner depth (147 − 2 × 1.6).
    const lost = 0.8 * (33 - 1.2) * (147 - 2 * 1.6);
    tiles.forEach((t, i) => {
      const [h, f] = [readStl(t.stl), readStl(full[i].stl)];
      expect(h.closed).toBe(true);
      expect(h.nearDuplicates).toBe(0);
      expect(f.volume - h.volume).toBeCloseTo(lost, 0);
    });
  });

  it("a top edge may take at most half a seam wall from each side", () => {
    const d = { ...seamed("half"), topEdge: { style: "round" as const, size: 0.6 } };
    expect(() => validateDesign(d)).toThrow(DesignError);
    expect(() => validateDesign(d)).toThrow(/topEdge.size 0.6 mm is more than half the seam wall \(0.8 mm\)/);
    expect(() => validateDesign({ ...d, seamWall: "full" })).not.toThrow();
    expect(() => validateDesign({ ...d, topEdge: { style: "round", size: 0.4 } })).not.toThrow();
    // A Flat top edge keeps its size for later: picking Half doesn't fail on it.
    expect(() => validateDesign({ ...d, topEdge: { style: "none", size: 0.6 } })).not.toThrow();
  });

  it("3D marks a seam as both its half walls round the gap", () => {
    const d = seamed("half");
    const v = generate(d).layout.dividers[0];
    const [r] = dividerFootprint(v, d.wall, d.tileGap, seamWallThickness(d));
    expect(r.x).toBeCloseTo(92.4 - 0.1 - 0.8, 6);
    expect(r.w).toBeCloseTo(1.8, 6);
  });

  it("a typed size moves a piece's wall off a seam by the seam's share", () => {
    const d = seamed("half");
    // c1's right wall on the seam, moved 10 mm further right: its shown size grows by 10.
    expect(sizedWallDelta(d, { side: { axis: "x", high: true }, line: 92.4 }, 102.4)).toBeCloseTo(10, 6);
    // Moved onto the drawer's wall, it no longer loses the seam's share.
    expect(sizedWallDelta(d, { side: { axis: "x", high: true }, line: 92.4 }, 196.4)).toBeCloseTo(104 + 0.1, 6);
  });

  it.each(TEMPLATES.map((t) => [t.name, t] as const))("%s: every tile closed with half seam walls and every finish", (_, t) => {
    const base = { ...loadDesign(t.text), seamWall: "half" as const };
    for (const d of [
      { ...base, junction: { ...base.junction, style: "none" as const }, scoop: 0, topEdge: { ...base.topEdge, style: "none" as const } },
      { ...base, scoop: 4, topEdge: { style: "round" as const, size: 0.4 } },
    ]) {
      const stls = generate(d).tiles.map((x) => readStl(x.stl));
      expect(stls.map((x) => x.closed)).toEqual(stls.map(() => true));
    }
  });
});
