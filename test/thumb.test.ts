import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, setNotch, setSeam, splitCell, type Design } from "../src/core/index.js";
import { CELL_PALETTE } from "../src/app/cellcolors.js";
import { ROW_THUMB, summarize } from "../src/app/thumb.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

const count = (svg: string, attr: string) => svg.split(` ${attr}`).length - 1;
/** Each compartment part a thumbnail draws: its compartment, the tile it's on and its fill. */
const cellFills = (svg: string) => [...svg.matchAll(/<rect data-cell="([^"]+)" data-on="(\d+)"[^>]* fill="([^"]+)"/g)].map((m) => ({ id: m[1], on: m[2], fill: m[3] }));

// Drawer 400 × 200 on a 256 bed: a forced seam splits the insert into two tiles.
const wide = (): Design => plainDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
// Drawer 200 × 150: one tile.
const small = (): Design => plainDesign("t", { w: 200, d: 150, h: 30 }, { w: 256, d: 256 });

describe("summarize: plan-view thumbnail", () => {
  it("draws one outlined rect per tile and no orange", () => {
    const s = summarize(wide(), ROW_THUMB);
    expect(s.tiles).toBe(2);
    expect(s.failed).toBe(false);
    expect(count(s.thumb, "data-tile")).toBe(2);
    expect(s.thumb).not.toMatch(/#C2410C/i);
  });

  it("one compartment across tiles: one colour on every tile, no tint per tile (#100, #105)", () => {
    // 400 × 400 on a 256 bed: four tiles, one compartment.
    const d = plainDesign("t", { w: 400, d: 400, h: 30 }, { w: 256, d: 256 });
    const parts = cellFills(summarize(d, ROW_THUMB).thumb);
    expect(new Set(parts.map((p) => p.on))).toEqual(new Set(["0", "1", "2", "3"]));
    expect(new Set(parts.map((p) => p.fill))).toEqual(new Set([CELL_PALETTE[0].tint]));
  });

  it("neighbouring compartments differ; each keeps its colour on every tile it spans", () => {
    // Two columns on a 400 × 400 drawer: each column spans a front and a back tile.
    const d = plainDesign("t", { w: 400, d: 400, h: 30 }, { w: 256, d: 256 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 200 }]);
    const parts = cellFills(summarize(d, ROW_THUMB).thumb);
    const by = (id: string) => [...new Set(parts.filter((p) => p.id === id).map((p) => p.fill))];
    expect(parts.filter((p) => p.id === "c1").length).toBeGreaterThan(1);
    expect(by("c1")).toHaveLength(1);
    expect(by("c2")).toHaveLength(1);
    expect(by("c1")[0]).not.toBe(by("c2")[0]);
  });

  it("sits on white, so the seam gaps stay white on a grey card", () => {
    expect(summarize(wide(), ROW_THUMB).thumb).toMatch(/^<svg[^>]*><rect [^>]*fill="#fff"\/>/);
  });

  it("pulls tiles apart on a seam: a white gap between their outlines", () => {
    const s = summarize(wide(), ROW_THUMB);
    const rects = [...s.thumb.matchAll(/<rect data-tile="" x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)].map((m) => [+m[1], +m[1] + +m[2]]);
    expect(rects).toHaveLength(2);
    const [a, b] = rects.sort((p, q) => p[0] - q[0]);
    // Outlines straddle the rect edge.
    expect(b[0] - a[1] - ROW_THUMB.stroke).toBeCloseTo(ROW_THUMB.gap, 1);
  });

  it("draws a dark bar for a divider that is not a seam, none for a seam divider", () => {
    const d = small();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    expect(count(summarize(d, ROW_THUMB).thumb, "data-div")).toBe(1);
    d.layout = setSeam(d.layout, "d1", "on");
    const s = summarize(d, ROW_THUMB);
    expect(s.tiles).toBe(2);
    expect(count(s.thumb, "data-div")).toBe(0);
  });

  it("draws a grey notch on a divider whose notch is on", () => {
    const d = small();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    expect(count(summarize(d, ROW_THUMB).thumb, "data-notch")).toBe(0);
    d.layout = setNotch(d.layout, "d1", {});
    const s = summarize(d, ROW_THUMB).thumb;
    expect(count(s, "data-notch")).toBe(1);
    expect(s).toMatch(/fill="#C3C9D0"/);
  });

  it("fits the box", () => {
    const s = summarize(wide(), ROW_THUMB).thumb;
    const [, w, h] = s.match(/<svg[^>]* width="([\d.]+)" height="([\d.]+)"/)!;
    expect(+w).toBeLessThanOrEqual(ROW_THUMB.w);
    expect(+h).toBeLessThanOrEqual(ROW_THUMB.h);
    expect(+w === ROW_THUMB.w || +h === ROW_THUMB.h).toBe(true);
  });
});
