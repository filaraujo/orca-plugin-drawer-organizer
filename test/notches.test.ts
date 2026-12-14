import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, generate, initGeometry, setDividerHeight, setNotch, splitCell, type Design } from "../src/core/index.js";
import { plainDesign } from "./fixtures.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 200×150×50 → insert 198×147×48, wall 1.6, floor 1.2. d1 (left|right) runs
// 143.8 mm; d2 (front/back) sits in the right compartment, 93.2 mm long.
const T = 1.6;
/** A U notch w wide and h deep: a rectangle above a half disc of radius w/2. */
const uArea = (w: number, h: number) => w * (h - w / 2) + (Math.PI * (w / 2) ** 2) / 2;

/** A plain design whose notches are today's sharp U, the shape these tests measure. */
function uDesign(drawer: Design["drawer"]): Design {
  const d = plainDesign("t", drawer, { w: 256, d: 256 });
  d.defaultNotch = { ...d.defaultNotch, shape: "u", lip: 0 };
  return d;
}

function twoDividers(): Design {
  const d = uDesign({ w: 200, d: 150, h: 50 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  // Clear of d1's notch: a divider standing against a notch dips with it.
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 20 }]);
  return d;
}
const tiles = (d: Design) => generate(d).tiles.map((t) => readStl(t.stl));
const volume = (d: Design) => tiles(d).reduce((a, s) => a + s.volume, 0);

describe("finger notches", () => {
  it("are off by default; a notch removes a 25 mm wide U, half the divider deep", () => {
    const d = twoDividers();
    const before = volume(d);
    d.layout = setNotch(d.layout, "d2", {});
    const after = tiles(d);
    expect(after.every((s) => s.closed)).toBe(true);
    // 48 mm divider: 24 mm deep, 25 wide.
    const removed = before - after.reduce((a, s) => a + s.volume, 0);
    expect(removed / (T * uArea(25, 24))).toBeCloseTo(1, 2);
  });

  it("depth follows the divider's height override", () => {
    const d = twoDividers();
    d.layout = setDividerHeight(d.layout, "d2", 30);
    const before = volume(d);
    d.layout = setNotch(d.layout, "d2", {});
    expect((before - volume(d)) / (T * uArea(25, 15))).toBeCloseTo(1, 2);
    expect(generate(d).layout.dividers.map((v) => [v.id, v.effectiveNotch])).toEqual([
      ["d1", null],
      ["d2", { width: 25, depth: 15, shape: "u", lip: 0 }],
    ]);
  });

  it("uses the design's notch defaults, and a divider's own width and depth over them", () => {
    const d = twoDividers();
    d.defaultNotch = { width: 30, depthRatio: 0.75, shape: "u", lip: 0 };
    d.layout = setNotch(d.layout, "d1", {});
    d.layout = setNotch(d.layout, "d2", { width: 20, depthRatio: 0.25 });
    expect(generate(d).layout.dividers.map((v) => v.effectiveNotch)).toEqual([
      { width: 30, depth: 36, shape: "u", lip: 0 },
      { width: 20, depth: 12, shape: "u", lip: 0 },
    ]);
    const plain = twoDividers();
    expect((volume(plain) - volume(d)) / (T * (uArea(30, 36) + uArea(20, 12)))).toBeCloseTo(1, 2);
  });

  it("rounds a notch shallower than half its width with corners of its depth", () => {
    const d = twoDividers();
    const before = volume(d);
    d.layout = setNotch(d.layout, "d2", { depthRatio: 0.2 }); // 9.6 deep, 25 wide
    const r = 9.6;
    const area = 25 * r - (2 - Math.PI / 2) * r * r; // rectangle minus two rounded corners
    expect((before - volume(d)) / (T * area)).toBeCloseTo(1, 2);
  });

  it("cuts both walls of a doubled seam divider, and tiles stay manifold", () => {
    // 400 wide: d1 at x = 192.4 carries the seam, as two 1.6 mm walls 38 mm tall.
    const d = uDesign({ w: 400, d: 200, h: 40 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
    expect(generate(d).seams.map((s) => s.dividerId)).toEqual(["d1"]);
    const before = volume(d);
    d.layout = setNotch(d.layout, "d1", {});
    const after = tiles(d);
    expect(after.every((s) => s.closed)).toBe(true);
    const removed = before - after.reduce((a, s) => a + s.volume, 0);
    expect(removed / (2 * T * uArea(25, 19))).toBeCloseTo(1, 2);
  });

  it("leaves the outer walls alone, and dips a divider standing against it within the notch", () => {
    // Notch on d1 at the middle of its 143.8 mm run; d2 butts d1 at its middle too, so its end
    // is cut as well (notchshapes.test.ts measures that cut).
    const d = uDesign({ w: 200, d: 150, h: 50 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ ratio: 0.5 }]);
    const before = volume(d);
    d.layout = setNotch(d.layout, "d1", {});
    expect(tiles(d).every((s) => s.closed)).toBe(true);
    expect((before - volume(d)) / (T * uArea(25, 24))).toBeGreaterThan(1.1);
  });

  it("turning the notch off removes it from the design JSON", () => {
    let layout = setNotch(twoDividers().layout, "d1", { width: 30 });
    expect(JSON.stringify(layout)).toContain('"notch":{"width":30}');
    layout = setNotch(layout, "d1", undefined);
    expect(JSON.stringify(layout)).not.toContain("notch");
  });

  it("rejects bad notch sizes, notches wider than the divider, and notches reaching the floor", () => {
    const problems = (d: Design) => {
      try {
        generate(d);
        return [];
      } catch (e) {
        expect(e).toBeInstanceOf(DesignError);
        return (e as DesignError).problems;
      }
    };
    const d = twoDividers();
    d.defaultNotch = { width: 0, depthRatio: 1, shape: "u", lip: 0 };
    expect(problems(d)).toEqual(
      expect.arrayContaining([expect.stringMatching(/defaultNotch.width/), expect.stringMatching(/defaultNotch.depthRatio/)]),
    );
    const e = twoDividers();
    e.layout = setNotch(e.layout, "d2", { width: 100 }); // d2 is 93.2 long
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch .*not narrower than the divider/)]);
    e.layout = setNotch(e.layout, "d2", { depthRatio: -0.5 });
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch depth/)]);
    // 20 mm tall divider, 95% deep: the notch bottom (1 mm) is not above the 1.2 mm floor.
    e.layout = setDividerHeight(setNotch(e.layout, "d2", { depthRatio: 0.95 }), "d2", 20);
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch reaches the floor/)]);
  });
});
