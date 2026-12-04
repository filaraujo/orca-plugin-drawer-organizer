import { beforeAll, describe, expect, it } from "vitest";
import { initGeometry, setNotch, setSeam, splitCell, type Design } from "../src/core/index.js";
import { ROW_THUMB, summarize } from "../src/app/thumb.js";
import { plainDesign } from "./fixtures.js";

beforeAll(async () => {
  await initGeometry();
});

const count = (svg: string, attr: string) => svg.split(` ${attr}`).length - 1;

// Drawer 400 × 200 on a 256 bed: a forced seam splits the insert into two tiles.
const wide = (): Design => plainDesign("t", { w: 400, d: 200, h: 30 }, { w: 256, d: 256 });
// Drawer 200 × 150: one tile.
const small = (): Design => plainDesign("t", { w: 200, d: 150, h: 30 }, { w: 256, d: 256 });

describe("summarize: plan-view thumbnail", () => {
  it("draws one tinted rect per tile, in the editor's tile order, and no orange", () => {
    const s = summarize(wide(), ROW_THUMB);
    expect(s.tiles).toBe(2);
    expect(count(s.thumb, "data-tile")).toBe(2);
    // tileColors(0).tint, tileColors(1).tint
    expect(s.thumb.indexOf("#E8F1FF")).toBeGreaterThan(-1);
    expect(s.thumb.indexOf("#E6F4EC")).toBeGreaterThan(s.thumb.indexOf("#E8F1FF"));
    expect(s.thumb).not.toMatch(/#C2410C/i);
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
