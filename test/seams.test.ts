import { beforeAll, describe, expect, it } from "vitest";
import {
  DesignError,
  equalParts,
  generate,
  initGeometry,
  setSeam,
  splitCell,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { readStl } from "./stl-reader.js";
import { testDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

// Defaults: clearance 1 / 1.5 / 2, wall 1.6, floor 1.2, corner 3, bed margin 5, tile gap 0.2.
// A 256 × 256 bed leaves a 246 × 246 usable bed.
const T = 1.6;
const G = 0.2;
const USABLE = 246;
const make = (drawer: Design["drawer"]) => testDesign("t", drawer, { w: 256, d: 256 });
const round = (v: number) => +v.toFixed(2);
const box = (stl: ReturnType<typeof readStl>) => [0, 1, 2].map((k) => round(stl.bbox.max[k] - stl.bbox.min[k]));
const dividerSeams = (layout: LayoutNode): Record<string, unknown> => {
  if (layout.kind === "cell") return {};
  return Object.assign(
    Object.fromEntries(layout.dividers.map((d) => [d.id, d.seam])),
    ...layout.children.map(dividerSeams),
  );
};
const expectPrintable = (tiles: ReturnType<typeof generate>["tiles"]) => {
  for (const t of tiles) {
    const stl = readStl(t.stl);
    expect(stl.closed).toBe(true);
    expect(t.fits).toBe(true);
    const [w, d] = box(stl);
    expect(w).toBeLessThanOrEqual(USABLE);
    expect(d).toBeLessThanOrEqual(USABLE);
  }
};

describe("seams: manual overrides", () => {
  it("stores the override per divider in the design JSON; auto removes it", () => {
    let layout = splitCell(make({ w: 200, d: 150, h: 40 }).layout, "c1", "x", equalParts(3));
    layout = setSeam(layout, "d1", "on");
    layout = setSeam(layout, "d2", "off");
    expect(dividerSeams(JSON.parse(JSON.stringify(layout)))).toEqual({ d1: "on", d2: "off" });
    layout = setSeam(layout, "d1", "auto");
    expect(dividerSeams(layout)).toEqual({ d1: undefined, d2: "off" });
    expect(JSON.stringify(layout)).not.toContain("auto");
  });

  it("rejects an unknown seam value", () => {
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    (d.layout as any).dividers[0].seam = "maybe";
    expect(() => generate(d)).toThrow(DesignError);
    expect(() => generate(d)).toThrow(/d1 seam/);
  });

  it("cuts a divider set to on even when the tray fits the bed", () => {
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    expect(generate(d).tiles).toHaveLength(1);

    d.layout = setSeam(d.layout, "d1", "on");
    const { tiles, seams, warnings, layout } = generate(d);
    expect(warnings).toEqual([]);
    expect(seams).toEqual([{ dividerId: "d1", axis: "x", position: expect.closeTo(92.4, 6), kind: "divider", manual: true, span: [0, 147] }]);
    expect(tiles.map((t) => t.id)).toEqual(["r1c1", "r1c2"]);
    expect(layout.dividers[0].seam).toBe(true);
    expectPrintable(tiles);
  });

  it("never cuts a divider set to off, and picks other dividers instead", () => {
    // Six equal columns, 598 wide: auto cuts d2 and d4 (three tiles of two columns).
    const d = make({ w: 600, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", equalParts(6));
    expect(generate(d).seams.map((s) => s.dividerId)).toEqual(["d2", "d4"]);

    d.layout = setSeam(d.layout, "d2", "off");
    const { tiles, seams, warnings } = generate(d);
    expect(warnings).toEqual([]);
    expect(seams.map((s) => s.dividerId)).not.toContain("d2");
    expect(seams.map((s) => s.dividerId)).toEqual(["d1", "d3", "d5"]);
    expect(tiles).toHaveLength(4);
    expectPrintable(tiles);
  });

  it("cuts the dividers an on-seam needs to run across a whole tile", () => {
    // d2 only runs across the front half; to carry a seam, d1 must be cut too.
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 70 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(d.layout, "d2", "on");
    const { tiles, seams, warnings } = generate(d);
    expect(warnings).toEqual([]);
    expect(seams.map((s) => [s.dividerId, s.manual])).toEqual([
      ["d1", false],
      ["d2", true],
    ]);
    expect(tiles.map((t) => t.id)).toEqual(["r1c1", "r1c2", "r2c1"]);
  });

  it("warns when an on-seam can't be honoured", () => {
    const d = make({ w: 200, d: 150, h: 40 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 70 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(d.layout, "d1", "off");
    d.layout = setSeam(d.layout, "d2", "on");
    const { tiles, seams, warnings } = generate(d);
    expect(seams).toEqual([]);
    expect(tiles).toHaveLength(1);
    expect(warnings).toEqual([expect.objectContaining({ kind: "seamNotPossible", dividerId: "d2" })]);
  });

  it("flags a tile too large when its only divider is off, and still exports it", () => {
    // Two compartments that each fit the bed, but the 398 mm tray doesn't.
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = setSeam(d.layout, "d1", "off");
    const { tiles, seams, warnings } = generate(d);
    expect(seams).toEqual([]);
    expect(tiles.map((t) => [t.id, t.fits])).toEqual([["r1c1", false]]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "tileTooLarge", tileId: "r1c1" })]);
    expect(readStl(tiles[0].stl).closed).toBe(true);
  });
});

describe("seams: oversized compartments", () => {
  it("forces a floor seam through a compartment larger than the bed", () => {
    // Insert 398 × 197 × 28, one compartment: split into two equal halves at x = 199.
    const { tiles, seams, warnings, layout } = generate(make({ w: 400, d: 200, h: 30 }));

    expect(warnings).toEqual([
      expect.objectContaining({ kind: "oversizeCompartment", compartmentId: "c1", axis: "x", forcedSeamPosition: 199 }),
    ]);
    expect(seams).toEqual([{ dividerId: null, axis: "x", position: 199, kind: "forced", manual: false, span: [0, 197] }]);
    expect(tiles.map((t) => [t.id, round(t.footprint.x), round(t.footprint.w)])).toEqual([
      ["r1c1", 0, 198.9],
      ["r1c2", 199.1, 198.9],
    ]);
    expectPrintable(tiles);
    const [left, right] = tiles.map((t) => readStl(t.stl));
    expect(box(left)).toEqual([198.9, 197, 28]);
    expect(box(right)).toEqual([198.9, 197, 28]);

    // No wall is added at a forced seam: the tray minus the gap cut through floor and outer walls.
    const rr = (w: number, dd: number, r: number) => w * dd - (4 - Math.PI) * r * r;
    const tray = rr(398, 197, 3) * 28 - rr(394.8, 193.8, 1.4) * 26.8;
    const gapCut = G * (197 * 1.2 + 2 * T * 26.8);
    expect((left.volume + right.volume) / (tray - gapCut)).toBeCloseTo(1, 3);
    // The compartment keeps its size; the seam runs through its floor.
    expect(layout.compartments.map((c) => round(c.w))).toEqual([394.8]);
  });

  it("splits a compartment into the fewest equal parts that fit", () => {
    // 698 wide → three parts of 232.67, seams at 232.67 and 465.33.
    const { tiles, seams, warnings } = generate(make({ w: 700, d: 200, h: 30 }));
    expect(seams.map((s) => [s.kind, round(s.position)])).toEqual([
      ["forced", 232.67],
      ["forced", 465.33],
    ]);
    // One warning for the compartment, listing both lines.
    expect(warnings).toHaveLength(1);
    const w = warnings[0];
    expect(w.kind === "oversizeCompartment" && w.forcedSeamPositions.map(round)).toEqual([232.67, 465.33]);
    expect(tiles.map((t) => t.id)).toEqual(["r1c1", "r1c2", "r1c3"]);
    expectPrintable(tiles);
  });

  it("forces the seam only in the half that needs it, beside divider seams", () => {
    // d1 front/back at y = 97.4 (seam on), d2 left|right in the front half at x = 192.4.
    // The front half splits on d2; only the back compartment (394.8 wide) needs a forced seam.
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    d.layout = setSeam(d.layout, "d1", "on");
    const { tiles, seams, warnings } = generate(d);
    expect(seams.map((s) => [s.dividerId, s.kind, s.position, s.span])).toEqual([
      ["d1", "divider", expect.closeTo(97.4, 6), [0, 398]],
      ["d2", "divider", 192.4, [0, expect.closeTo(97.4, 6)]],
      [null, "forced", 199, [expect.closeTo(97.4, 6), 197]],
    ]);
    expect(warnings).toEqual([expect.objectContaining({ kind: "oversizeCompartment", compartmentId: "c2" })]);
    expect(tiles.map((t) => t.id)).toEqual(["r1c1", "r1c2", "r2c1", "r2c2"]);
    expectPrintable(tiles);
  });

  it("places a forced seam a bed length from the piece edge when equal parts don't fit", () => {
    // d1 at x = 102.4 is off, so the piece runs from x = 0 while the compartment starts
    // at 104: equal parts of the compartment alone would leave a 300 mm left tile.
    const d = make({ w: 700, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = setSeam(d.layout, "d1", "off");
    const { tiles, warnings } = generate(d);
    expect(warnings.map((w) => w.kind)).not.toContain("tileTooLarge");
    expect(tiles).toHaveLength(3);
    expectPrintable(tiles);
  });

  it("one floor cut through two oversized compartments warns for each (#117)", () => {
    // Insert 396 × 394 split front/back: one forced line x ≈ 198 runs through both floors.
    const d = make({ w: 398, d: 397, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 194.6 }]);
    const { seams, warnings } = generate(d);
    expect(seams.filter((s) => s.kind === "forced" && s.axis === "x")).toHaveLength(1);
    const x = warnings.filter((w) => w.kind === "oversizeCompartment" && w.axis === "x");
    expect(x.map((w) => w.kind === "oversizeCompartment" && w.compartmentId)).toEqual(["c1", "c2"]);
  });

  it("moves a forced seam off a divider it would land on", () => {
    // Back compartment 394.8 wide; its equal-parts line x = 199 lands on d2 (front half, off,
    // centred at x = 1.6 + 195.2 + 0.8 = 197.6), so the line moves just past d2.
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 195.2 }]);
    d.layout = setSeam(d.layout, "d1", "off");
    d.layout = setSeam(d.layout, "d2", "off");
    const { tiles, seams, warnings } = generate(d);
    expect(warnings.map((w) => w.kind)).toEqual(["oversizeCompartment"]);
    expect(seams).toHaveLength(1);
    expect(Math.abs(seams[0].position - 197.6)).toBeGreaterThanOrEqual(T + G);
    expectPrintable(tiles);
  });

  it("numbers rows and columns by position when forced seams run in several pieces", () => {
    const d = make({ w: 1200, d: 1000, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 300 }, { mm: 650 }]);
    d.layout = splitCell(d.layout, "c3", "x", [{ mm: 330 }, { mm: 510 }, { mm: 720 }]);
    const { tiles } = generate(d);
    expectPrintable(tiles);
    // Within a row, column numbers follow x; rows follow y.
    const rows = new Map<number, typeof tiles>();
    for (const t of tiles) rows.set(t.row, [...(rows.get(t.row) ?? []), t]);
    for (const row of rows.values()) {
      const xs = row.sort((a, b) => a.col - b.col).map((t) => t.footprint.x);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      expect(row.map((t) => t.col)).toEqual(row.map((_, i) => i + 1));
    }
    const rowY = [...rows.keys()].sort((a, b) => a - b).map((r) => Math.min(...rows.get(r)!.map((t) => t.footprint.y)));
    expect(rowY).toEqual([...rowY].sort((a, b) => a - b));
  });

  it("doubles a divider's walls only where a seam runs along it", () => {
    // Insert 498 × 397, d1 (full depth) at x = 192.4: c1 190 and c2 303.2 wide, both 393.8
    // deep, so a forced front/back seam crosses d1 and d1 is cut in two segments.
    const d = make({ w: 500, d: 400, h: 30 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    const { tiles, seams, layout } = generate(d);
    expectPrintable(tiles);
    expect(seams.filter((s) => s.dividerId === "d1").length).toBeGreaterThanOrEqual(2);
    // Each compartment beside d1 shrinks by (t + g) / 2 once, not once per segment.
    expect(layout.compartments.map((c) => round(c.w))).toEqual([189.1, 302.3]);
  });

  it("still finds a forced seam when the first lines it tries all land on dividers", () => {
    // Front half: off dividers centred at x = 152, 199 and 246 (the equal-parts line and the
    // bed-length lines from both ends). The back compartment must still be split.
    const d = make({ w: 400, d: 200, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 95 }]);
    // Free-space mm: centre = 1.6 + mm + k·1.6 + 0.8 → mm = 149.6, 195, 240.4.
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 149.6 }, { mm: 195 }, { mm: 240.4 }]);
    for (const id of ["d1", "d2", "d3", "d4"]) d.layout = setSeam(d.layout, id, "off");
    const { tiles, seams, warnings } = generate(d);
    expect(warnings.map((w) => w.kind)).toEqual(["oversizeCompartment"]);
    for (const s of seams) {
      for (const c of [152, 199, 246]) expect(Math.abs(s.position - c)).toBeGreaterThanOrEqual(T + G - 1e-6);
    }
    expectPrintable(tiles);
  });

  it("doesn't warn that an on-seam is impossible when it is cut where a forced seam allows", () => {
    // d1 front/back at y = 301.1 (off); d2 left|right in the front half (on). The front
    // compartments are 300 deep, so a forced seam crosses d2 and d2 is cut in one piece.
    const d = make({ w: 200, d: 600, h: 30 });
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 298.5 }]);
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 90 }]);
    d.layout = setSeam(d.layout, "d1", "off");
    d.layout = setSeam(d.layout, "d2", "on");
    const { tiles, layout, warnings } = generate(d);
    expect(layout.dividers.find((v) => v.id === "d2")!.seam).toBe(true);
    expect(warnings.map((w) => w.kind)).not.toContain("seamNotPossible");
    expectPrintable(tiles);
  });

  it("stays fast and gives one warning per compartment and axis on a large empty drawer", () => {
    const t0 = performance.now();
    const { tiles, warnings } = generate(make({ w: 1000, d: 1000, h: 30 }));
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(tiles).toHaveLength(25); // 998 × 997 on a 246 bed: 5 × 5
    expect(warnings.map((w) => w.kind === "oversizeCompartment" && w.axis).sort()).toEqual(["x", "y"]);
    expectPrintable(tiles);
  });

  it("does not block export: every tile has an STL with warnings present", () => {
    const { tiles, warnings } = generate(make({ w: 600, d: 500, h: 30 }));
    expect(warnings.length).toBeGreaterThan(0);
    expect(tiles).toHaveLength(9);
    expectPrintable(tiles);
  });
});
