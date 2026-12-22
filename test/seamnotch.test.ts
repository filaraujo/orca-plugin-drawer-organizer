import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, generate, initGeometry, layoutOf, loadDesign, serializeDesign, setNotch, setStretchNotch, stretchNotchOn, stretchSpans, validateDesign, type Design } from "../src/core/index.js";
import { segmentKey, type WallSegment } from "../src/core/segments.js";
import { example } from "./scenarios/examples.js";
import { readStl } from "./support/stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const volume = (d: Design) => generate(d).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);

const AB = ["c7|c2"];
const DE = ["c4|c5"];
const AD = ["c1|c4", "c7|c4"];
const BE = ["c2|c5"];

function middle(d: Design, keys: string[]): number {
  const segs = layoutOf(d).segments.filter((s) => keys.includes(`${s.cells[0]}|${s.cells[1]}`));
  return (Math.min(...segs.map((s) => s.from)) + Math.max(...segs.map((s) => s.to))) / 2;
}

describe("stretch notches (#306)", () => {
  it("the seams round a crossing each take a notch per compartment along them, cut in both walls; D holds one for each of A's two (#560)", () => {
    let d = example("Bits and drivers");
    const volumes = [volume(d)];
    for (const keys of [AB, DE, AD, BE]) {
      d = setStretchNotch(d, keys, {});
      volumes.push(volume(d));
    }
    expect(volumes[1]).toBeLessThan(volumes[0] - 100);
    expect(volumes[2]).toBeLessThan(volumes[1] - 100);
    expect(volumes[3]).toBeLessThan(volumes[2] - 100);
    expect(volumes[4]).toBeLessThan(volumes[3] - 100);
    const g = generate(d);
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    const placed = g.layout.dividers.flatMap((v) => v.notches.map((n) => ({ ...n, id: v.id })));
    expect(placed).toHaveLength(5);
    expect(g.layout.dividers.flatMap((v) => v.notchesOff ?? [])).toEqual([]);
    for (const keys of [AB, DE, BE]) {
      const n = placed.find((x) => x.on?.join() === keys.join())!;
      expect(n.along).toBeCloseTo(middle(d, keys), 6);
    }
    const onAD = placed.filter((x) => x.on?.join() === AD.join()).map((n) => n.along);
    expect(onAD).toHaveLength(2);
    AD.forEach((key, i) => expect(onAD[i]).toBeCloseTo(middle(d, [key]), 6));
    expect(g.layout.dividers.every((v) => v.effectiveNotch === null)).toBe(true);
  });

  it.each(["chamfer", "round"] as const)("finishes the four notches round a crossing with a %s, every tile closed", (style) => {
    let d = example("Bits and drivers");
    for (const keys of [AB, DE, AD, BE]) d = setStretchNotch(d, keys, {});
    const g = generate({ ...d, topEdge: { style, size: 0.6 } });
    expect(g.tiles.map((t) => readStl(t.stl)).map((s) => s.closed && s.nearDuplicates === 0)).toEqual(g.tiles.map(() => true));
  });

  it("turns off on its stretch only, and round-trips through the file", () => {
    let d = example("Bits and drivers");
    d = setStretchNotch(setStretchNotch(d, AB, {}), DE, { width: 30 });
    expect(stretchNotchOn(d, AB)).toEqual({ on: AB });
    d = setStretchNotch(d, AB, undefined);
    expect(stretchNotchOn(d, AB)).toBeUndefined();
    expect(d.stretchNotches).toEqual([{ width: 30, on: DE }]);
    expect(loadDesign(serializeDesign(d)).stretchNotches).toEqual(d.stretchNotches);
    expect("stretchNotches" in setStretchNotch(d, DE, undefined)).toBe(false);
  });

  it("is skipped once its stretch is gone, and checked like a divider's notch", () => {
    const d = example("Bits and drivers");
    const gone = { ...d, stretchNotches: [{ on: ["zz|zz"] }] };
    expect(generate(gone).layout.dividers.every((v) => !v.notches.length)).toBe(true);
    expect(() => validateDesign({ ...d, stretchNotches: [{ on: [] }] })).toThrow(DesignError);
    expect(() => validateDesign({ ...d, stretchNotches: [{ on: AB, width: 500 }] })).toThrow(/stretch notch c7\|c2 .* narrower than the stretch/);
  });
});

describe("stretch notches, one per compartment (#455)", () => {
  /** A seam on `d1` from 0 to 300 with B's dividers at `b` above it and A's at `a` below. */
  function seam(b: number[], a: number[]): WallSegment[] {
    const ends = (cuts: number[]) => [0, ...cuts, 300];
    const cellAt = (side: string, cuts: number[], x: number) => `${side}${ends(cuts).findIndex((e, i, all) => x >= e && x < all[i + 1]) + 1}`;
    const xs = [...new Set(ends([...b, ...a]))].sort((p, q) => p - q);
    return xs.slice(0, -1).map((from, i) => {
      const to = xs[i + 1];
      const mid = (from + to) / 2;
      return { dividerId: "d1", axis: "y", cells: [cellAt("b", b, mid), cellAt("a", a, mid)], from, to, facing: [from, to], rect: { x: from, y: 0, w: to - from, d: 2 } };
    });
  }
  const all = (segs: WallSegment[]) => segs.map((s) => segmentKey(s.cells));
  const mids = (segs: WallSegment[]) => stretchSpans(all(segs), segs).map((s) => (s.from + s.to) / 2);

  it("lined-up dividers: a notch in the middle of each compartment", () => {
    expect(mids(seam([100, 200], [100, 200]))).toEqual([50, 150, 250]);
  });

  it("offset dividers: a compartment a divider from the other side meets inside takes none", () => {
    expect(mids(seam([100, 200], [150]))).toEqual([50, 250]);
    expect(mids(seam([100], [150]))).toEqual([50, 225]);
  });

  it("a compartment facing several whole ones holds a notch for each (#560)", () => {
    expect(mids(seam([100, 200], []))).toEqual([50, 150, 250]);
    expect(mids(seam([100, 200], [100, 150, 200]))).toEqual([50, 125, 175, 250]);
    const segs = seam([], [100]);
    expect(stretchSpans([segmentKey(segs[0].cells)], segs)).toEqual([{ dividerId: "d1", from: 0, to: 100 }]);
  });

  it("counts the whole seam line: a compartment that meets a second wall in line is met inside its length (#560)", () => {
    // Free pieces have a wall per pair of pieces: x faces p across d1 and q across d2, in line; q faces y too.
    const seg = (dividerId: string, cells: [string, string], from: number, to: number, y = 0): WallSegment => ({ dividerId, axis: "y", cells, from, to, facing: [from, to], rect: { x: from, y, w: to - from, d: 2 } });
    const d1 = seg("d1", ["x", "p"], 0, 100);
    const d2 = [seg("d2", ["x", "q"], 100, 200), seg("d2", ["y", "q"], 200, 300)];
    expect(stretchSpans(["x|q"], d2)).toHaveLength(1);
    expect(stretchSpans(["x|q"], [d1, ...d2])).toEqual([]);
    expect(stretchSpans(["x|p"], [d1, ...d2])).toHaveLength(1);
    expect(stretchSpans(["y|q"], [d1, ...d2])).toHaveLength(1);
    expect(stretchSpans(["x|q"], [seg("d1", ["x", "p"], 0, 100, 50), ...d2])).toHaveLength(1);
  });

  it("only the stretch's own segments", () => {
    const segs = seam([100, 200], [100, 200]);
    expect(stretchSpans(all(segs).slice(1), segs).map((s) => s.from)).toEqual([100, 200]);
  });
});

describe("a wall seam's own notch, picked whole (#455)", () => {
  const cols = (p: string, at: number[], last?: object) => ({
    kind: "split",
    axis: "x",
    children: [0, ...at].map((_, i) => (i === at.length && last ? last : { kind: "cell", id: `${p}${i + 1}` })),
    dividers: at.map((mm, i) => ({ id: `${p}d${i + 1}`, at: { mm } })),
  });
  function twoPieces(b: number[], a: number[]): Design {
    const { stretchNotches: _s, ...base } = example("Bits and drivers");
    const right = { kind: "split", axis: "y", children: [{ kind: "cell", id: "a8" }, { kind: "cell", id: "a9" }], dividers: [{ id: "ah", at: { mm: 288 } }] };
    const layout = { kind: "split", axis: "y", children: [cols("a", a, right), cols("b", b)], dividers: [{ id: "seam", at: { mm: 369 }, seam: "on" }] };
    return loadDesign(serializeDesign({ ...base, drawer: { w: 186, d: 504, h: 50 }, layout } as unknown as Design));
  }
  const cut = (d: Design) => generate({ ...d, layout: setNotch(d.layout, "seam", { width: 30 }) }).layout.dividers.find((v) => v.id === "seam")!;

  it("cuts one notch per compartment, not one in the middle", () => {
    const v = cut(twoPieces([60, 120], [60, 120]));
    expect(v.notches.map((n) => Math.round(n.along))).toEqual([32, 93, 154]);
  });

  it("follows the same rule for offset dividers", () => {
    expect(cut(twoPieces([60, 120], [90])).notches).toHaveLength(2);
  });
});
