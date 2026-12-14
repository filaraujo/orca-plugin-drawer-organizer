import { beforeAll, describe, expect, it } from "vitest";
import {
  DesignError,
  generate,
  initGeometry,
  loadDesign,
  NOTCH_SHAPES,
  serializeDesign,
  setNotch,
  splitCell,
  type Design,
  type NotchOverride,
  type NotchShape,
} from "../src/core/index.js";
import { edgeDepth, notchCut, notchEdge, stemEdge } from "../src/core/notch.js";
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
/** Area of `edge` from `from` to `to` along it. */
const areaBetween = (edge: [number, number][], from: number, to: number) => {
  let a = 0;
  const n = 4000;
  for (let i = 0; i < n; i++) a += edgeDepth(edge, from + ((i + 0.5) * (to - from)) / n) * ((to - from) / n);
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

describe("a notch over a T", () => {
  it("dips the divider standing against it the same way, tiles closed", () => {
    for (const shape of NOTCH_SHAPES) {
      for (const lip of [0, 3]) {
        const plain = tee(undefined);
        const d = tee({ shape, lip });
        const after = tiles(d);
        expect(after.every((s) => s.closed), `${shape} lip ${lip}`).toBe(true);
        const removed = volume(plain) - after.reduce((a, s) => a + s.volume, 0);
        // The stem's end, from d1's face outward, as deep as the notch that far from its middle.
        const [d1, d2] = generate(d).layout.dividers;
        const middle = d1.y + d1.d / 2;
        const edge = notchEdge(shape, 25, 24, lip);
        const dip = stemEdge(edge, d2.y + d2.d / 2 - middle, d1.x + d1.w / 2, 1);
        const stem = areaBetween(dip, d1.x + d1.w, dip[dip.length - 1][0]);
        expect(stem).toBeGreaterThan(20);
        expect(removed / (T * (edgeArea(edge) + stem))).toBeCloseTo(1, 2);
      }
    }
  });

  it("cuts the junction finishes there, tiles closed", () => {
    for (const shape of NOTCH_SHAPES) {
      const d = tee({ shape, lip: 3 }, 70, "round");
      expect(tiles(d).every((s) => s.closed), shape).toBe(true);
      // Every finish in the notch is cut down with it: nothing stands above the notch there.
      expect(volume(tee(undefined, 70, "round")) - volume(d)).toBeGreaterThan(volume(tee(undefined)) - volume(tee({ shape, lip: 3 })));
    }
  });

  it("dips a divider standing against a seam, tiles closed", () => {
    // 400 wide: d1 at x = 192.4 carries a seam; d2 stands against it at 90 mm, inside its notch.
    const seamTee = (notch?: NotchOverride) => {
      const d = plainDesign("t", { w: 400, d: 200, h: 40 }, { w: 256, d: 256 });
      d.layout = splitCell(d.layout, "c1", "x", [{ mm: 190 }]);
      d.layout = splitCell(d.layout, "c2", "y", [{ mm: 90 }]);
      if (notch) d.layout = setNotch(d.layout, "d1", notch);
      return d;
    };
    for (const shape of NOTCH_SHAPES) {
      const after = tiles(seamTee({ shape, lip: 3 }));
      expect(after.every((s) => s.closed), shape).toBe(true);
      const removed = volume(seamTee()) - after.reduce((a, s) => a + s.volume, 0);
      expect(removed).toBeGreaterThan(2 * T * edgeArea(notchEdge(shape, 25, 19, 3)) + T * 10);
    }
  });
});

describe("notch settings", () => {
  it("open as a sharp U in a design saved before shapes existed, cut as before", () => {
    // d2 clear of d1's notch: a notch over a T now dips the divider standing there too.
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

  it("new designs get a cove with 3 mm lips", () => {
    expect(tee().defaultNotch).toEqual({ width: 25, depthRatio: 0.5, shape: "cove", lip: 3 });
  });

  it("keep a divider's shape and lip through save and load", () => {
    const d = tee({ shape: "catenary", lip: 2 });
    expect(loadDesign(serializeDesign(d))).toEqual(d);
  });

  it("reject an unknown shape, a negative lip, and a lip that eats the notch", () => {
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
    expect(problems(tee({ lip: 12.5 }))).toEqual([expect.stringMatching(/d1 notch lip 12.5 mm is not smaller/)]);
    const d = tee();
    d.defaultNotch = { ...d.defaultNotch, shape: "square" as NotchShape, lip: 20 };
    expect(problems(d)).toEqual([expect.stringMatching(/defaultNotch.shape must be one of/)]);
    d.defaultNotch.shape = "cove";
    expect(problems(d)).toEqual([expect.stringMatching(/defaultNotch.lip 20 mm is not smaller than half the notch width/)]);
  });
});
