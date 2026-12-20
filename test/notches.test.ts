import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, dividerHeight, fitDividerNotch, fittedNotch, generate, initGeometry, setDividerHeight, setNotch, splitCell, type Design } from "../src/core/index.js";
import { plainDesign } from "./support/designs.js";
import { readStl } from "./support/stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const T = 1.6;
const uArea = (w: number, h: number) => w * (h - w / 2) + (Math.PI * (w / 2) ** 2) / 2;

function uDesign(drawer: Design["drawer"]): Design {
  const d = plainDesign("t", drawer, { w: 256, d: 256 });
  d.defaultNotch = { ...d.defaultNotch, shape: "u", lip: 0 };
  return d;
}

function twoDividers(): Design {
  const d = uDesign({ w: 200, d: 150, h: 50 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 70 }]);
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
    const d = uDesign({ w: 200, d: 150, h: 50 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 20 }]);
    d.defaultNotch = { width: 30, depthRatio: 0.75, shape: "u", lip: 0 };
    d.layout = setNotch(d.layout, "d1", {});
    d.layout = setNotch(d.layout, "d2", { width: 20, depthRatio: 0.25 });
    expect(generate(d).layout.dividers.map((v) => v.effectiveNotch)).toEqual([
      { width: 30, depth: 36, shape: "u", lip: 0 },
      { width: 20, depth: 12, shape: "u", lip: 0 },
    ]);
    const plain = { ...d, layout: setNotch(setNotch(d.layout, "d1", undefined), "d2", undefined) };
    expect((volume(plain) - volume(d)) / (T * (uArea(30, 36) + uArea(20, 12)))).toBeCloseTo(1, 2);
  });

  it("rounds a notch shallower than half its width with corners of its depth", () => {
    const d = twoDividers();
    const before = volume(d);
    d.layout = setNotch(d.layout, "d2", { depthRatio: 0.2 });
    const r = 9.6;
    const area = 25 * r - (2 - Math.PI / 2) * r * r;
    expect((before - volume(d)) / (T * area)).toBeCloseTo(1, 2);
  });

  it("cuts both walls of a doubled seam divider, and tiles stay manifold", () => {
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

  it("leaves the outer walls and a divider butting beside it alone", () => {
    const d = uDesign({ w: 200, d: 150, h: 50 });
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 86 }]);
    const before = volume(d);
    d.layout = setNotch(d.layout, "d1", {});
    expect((before - volume(d)) / (T * uArea(25, 24))).toBeCloseTo(1, 2);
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
    e.layout = setNotch(e.layout, "d2", { width: 100 });
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch .*not narrower than the divider/)]);
    e.layout = setNotch(e.layout, "d2", { depthRatio: -0.5 });
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch depth/)]);
    e.layout = setDividerHeight(setNotch(e.layout, "d2", { depthRatio: 0.95 }), "d2", 20);
    expect(problems(e)).toEqual([expect.stringMatching(/d2 notch reaches the floor/)]);
  });

  it("a default notch too big for a divider that takes it names the default, and fitDividerNotch gives that divider one that fits (#454)", () => {
    const problems = (d: Design) => {
      try {
        generate(d);
        return [];
      } catch (e) {
        return (e as DesignError).problems;
      }
    };
    const d = twoDividers();
    d.layout = setNotch(d.layout, "d2", {});
    d.defaultNotch = { ...d.defaultNotch, width: 120 };
    expect(problems(d)).toEqual([expect.stringMatching(/^defaultNotch\.width 120 mm is too wide for divider d2 \(120 mm in a [\d.]+ mm divider\)$/)]);
    const fit = fitDividerNotch(d, "d2")!;
    const length = generate({ ...d, defaultNotch: { ...d.defaultNotch, width: 25 } }).layout.dividers.find((v) => v.id === "d2")!.w;
    expect(fit).toEqual(fittedNotch(d, dividerHeight(d, undefined), length));
    expect(problems({ ...d, layout: setNotch(d.layout, "d2", fit) })).toEqual([]);
    expect(fitDividerNotch(d, "d1")).toBeUndefined();

    const low = twoDividers();
    low.layout = setDividerHeight(setNotch(low.layout, "d2", {}), "d2", 2);
    expect(problems(low)).toEqual([expect.stringMatching(/^defaultNotch\.depthRatio is too deep for divider d2: it reaches the floor/)]);
    const shallow = fitDividerNotch(low, "d2")!;
    expect(shallow.width).toBeUndefined();
    expect(problems({ ...low, layout: setNotch(low.layout, "d2", shallow) })).toEqual([]);
  });
});
