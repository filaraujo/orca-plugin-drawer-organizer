import { beforeAll, describe, expect, it } from "vitest";
import {
  DesignError,
  generate,
  initGeometry,
  loadDesign,
  NOTCH_SHAPES,
  newDesign,
  serializeDesign,
  setNotch,
  splitCell,
  type Design,
  type NotchOverride,
  type NotchShape,
} from "../src/core/index.js";
import { notchCut, notchEdge, notchSpan } from "../src/core/notch.js";
import { plainDesign } from "./fixtures.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const T = 1.6;
const tiles = (d: Design) => generate(d).tiles.map((t) => readStl(t.stl));
const volume = (d: Design) => tiles(d).reduce((a, s) => a + s.volume, 0);
/** Area between the wall top and a notch's side view (the edge closed at depth 0). */
const edgeArea = (edge: [number, number][]) => {
  let a = 0;
  for (let i = 0; i < edge.length - 1; i++) a += ((edge[i + 1][0] - edge[i][0]) * (edge[i][1] + edge[i + 1][1])) / 2;
  return a;
};

// Drawer 200×150×50 → insert 198×147×48, 48 mm dividers. d1 runs front to back at x = 100 (its
// middle at y 73.5); d2 runs left to right in the right compartment from d1 to the outer wall,
// at `stemAt` mm from the front: 70 puts it inside d1's notch, 10 well clear of it.
function tee(notch?: NotchOverride, stemAt = 70, junction: Design["junction"]["style"] = "none"): Design {
  const d = plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.junction = { style: junction, size: 2 };
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: stemAt }]);
  if (notch) d.layout = setNotch(d.layout, "d1", notch);
  return d;
}

describe("notch profiles", () => {
  it("cut their full depth in the middle and nothing past the mouth", () => {
    for (const shape of NOTCH_SHAPES) {
      expect(notchCut(shape, 0, 30, 20)).toBeCloseTo(20, 9);
      expect(notchCut(shape, 15.01, 30, 20)).toBe(0);
    }
    // Cove: depth·(1 − t³); catenary: through both top corners.
    expect(notchCut("cove", 7.5, 30, 20)).toBeCloseTo(20 * (1 - 0.125), 9);
    expect(notchCut("catenary", 14.999999, 30, 20)).toBeCloseTo(0, 4);
    // The catenary narrows toward the bottom: at half width it is shallower than the cove.
    expect(notchCut("catenary", 7.5, 30, 20)).toBeLessThan(notchCut("cove", 7.5, 30, 20));
  });

  it("keep their area without a lip, and a lip only rounds the two top corners", () => {
    const cove = notchEdge("cove", 30, 20, 0);
    expect(edgeArea(cove) / (30 * 20 * 0.75)).toBeCloseTo(1, 2);
    const lipped = notchEdge("cove", 30, 20, 3);
    // Wider at the top, a little more cut away, same depth in the middle.
    expect(lipped[0][0]).toBeLessThan(cove[0][0] - 0.5);
    expect(edgeArea(lipped)).toBeGreaterThan(edgeArea(cove));
    expect(edgeArea(lipped) - edgeArea(cove)).toBeLessThan(2 * 3 * 3);
    expect(Math.max(...lipped.map(([, d]) => d))).toBeCloseTo(20, 2);
    // A lip rounds the U's corners too.
    expect(edgeArea(notchEdge("u", 25, 24, 3))).toBeGreaterThan(edgeArea(notchEdge("u", 25, 24, 0)));
  });
});

describe("notch shapes on a divider", () => {
  for (const shape of NOTCH_SHAPES) {
    for (const lip of [0, 3]) {
      it(`${shape}, lip ${lip}: removes its side view through the wall, tiles closed`, () => {
        const d = tee(undefined, 10);
        const before = volume(d);
        d.layout = setNotch(d.layout, "d1", { shape, lip });
        const after = tiles(d);
        expect(after.every((s) => s.closed)).toBe(true);
        const removed = before - after.reduce((a, s) => a + s.volume, 0);
        // d1: 48 mm tall, notch 25 wide, 24 deep, centred, nothing standing against it there.
        expect(removed / (T * edgeArea(notchEdge(shape, 25, 24, lip)))).toBeCloseTo(1, 2);
      });
    }
  }

  it("cuts both walls of a seam, tiles closed", () => {
    for (const shape of NOTCH_SHAPES) {
      // 400 wide: d1 at x = 192.4 carries a seam, as two 1.6 mm walls 38 mm tall.
      const d = plainDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
      d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
      expect(generate(d).seams.map((s) => s.dividerId)).toEqual(["d1"]);
      const before = volume(d);
      d.layout = setNotch(d.layout, "d1", { shape, lip: 3 });
      const after = tiles(d);
      expect(after.every((s) => s.closed)).toBe(true);
      const removed = before - after.reduce((a, s) => a + s.volume, 0);
      expect(removed / (2 * T * edgeArea(notchEdge(shape, 25, 19, 3)))).toBeCloseTo(1, 2);
    }
  });
});

// Keeping a notch off a T is #302; until then it is cut from its own divider only.
describe("a notch over a T", () => {
  it("leaves the divider standing against it alone, tiles closed", () => {
    for (const shape of NOTCH_SHAPES) {
      for (const lip of [0, 3]) {
        for (const junction of ["none", "round"] as const) {
          const d = tee({ shape, lip }, 70, junction);
          const after = tiles(d);
          expect(after.every((s) => s.closed), `${shape} lip ${lip} ${junction}`).toBe(true);
          const removed = volume(tee(undefined, 70, junction)) - after.reduce((a, s) => a + s.volume, 0);
          // At most d1's own notch (and, with round junctions, the finishes in its faces): nothing of d2 is cut.
          const ratio = removed / (T * edgeArea(notchEdge(shape, 25, 24, lip)));
          expect(ratio).toBeGreaterThan(0.9);
          expect(ratio).toBeLessThan(junction === "none" ? 1.01 : 1.1);
        }
      }
    }
  });
});

describe("notch settings", () => {
  it("open as a sharp U in a design saved before shapes existed, cut as before", () => {
    const now = tee({}, 10);
    now.defaultNotch = { ...now.defaultNotch, shape: "u", lip: 0 };
    const old = JSON.parse(serializeDesign(now));
    old.defaultNotch = { width: 25, depthRatio: 0.5 };
    const loaded = loadDesign(JSON.stringify(old));
    expect(loaded.defaultNotch).toEqual({ width: 25, depthRatio: 0.5, shape: "u", lip: 0 });
    const stl = (d: Design) => generate(d).tiles.map((t) => Buffer.from(t.stl).toString("base64"));
    expect(stl(loaded)).toEqual(stl(now));
    // The sharp U removes exactly its rectangle over a half disc.
    const uArea = 25 * (24 - 12.5) + (Math.PI * 12.5 ** 2) / 2;
    expect((volume(tee(undefined, 10)) - volume(loaded)) / (T * uArea)).toBeCloseTo(1, 2);
  });

  it("new designs get a U 50 mm wide, 20 % deep, with 10 mm lips", () => {
    expect(newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 }).defaultNotch).toEqual({ width: 50, depthRatio: 0.2, shape: "u", lip: 10 });
  });

  it("keep a divider's shape and lip through save and load", () => {
    const d = tee({ shape: "catenary", lip: 2 });
    expect(loadDesign(serializeDesign(d))).toEqual(d);
  });

  it("reject an unknown shape and a negative lip, and cap a lip too big for the notch", () => {
    const problems = (d: Design) => {
      try {
        generate(d);
        return [];
      } catch (e) {
        expect(e).toBeInstanceOf(DesignError);
        return (e as DesignError).problems;
      }
    };
    expect(problems(tee({ shape: "v" as NotchShape }))).toEqual([expect.stringMatching(/d1 notch shape must be one of u, cove, catenary/)]);
    expect(problems(tee({ lip: -1 }))).toEqual([expect.stringMatching(/d1 notch lip must be 0 or more/)]);
    // A lip too big for the notch is capped to fit it (under half its width and its depth), not rejected.
    expect(problems(tee({ lip: 12.5 }))).toEqual([]);
    expect(generate(tee({ lip: 12.5 })).layout.dividers[0].effectiveNotch!.lip).toBeCloseTo(11.3, 9);
    // Lips widen the cut past the notch's width: the whole cut has to fit the 143.8 mm divider.
    const extra = notchSpan({ shape: "cove", width: 140, depth: 24, lip: 5 }) - 140;
    expect(extra).toBeGreaterThan(1);
    const wide = 143.8 - extra / 2;
    expect(problems(tee({ shape: "cove", width: wide, lip: 5 }))).toEqual([expect.stringMatching(/d1 notch [\d.]+ mm with its lips is not narrower than the divider/)]);
    expect(problems(tee({ shape: "cove", width: wide, lip: 0 }))).toEqual([]);
    const d = tee();
    d.defaultNotch = { ...d.defaultNotch, shape: "square" as NotchShape, lip: 20 };
    expect(problems(d)).toEqual([expect.stringMatching(/defaultNotch.shape must be one of/)]);
    d.defaultNotch.shape = "cove";
    expect(problems(d)).toEqual([expect.stringMatching(/defaultNotch.lip 20 mm is not smaller than half the notch width/)]);
  });
});
