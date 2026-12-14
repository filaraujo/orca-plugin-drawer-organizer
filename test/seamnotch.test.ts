// Finger notches on stretches of seams (#306): each seam between two pieces holds its own notch, centred on
// its stretch, so the four seams round a crossing can all have one and none moves another.
import { beforeAll, describe, expect, it } from "vitest";
import { DesignError, generate, initGeometry, layoutOf, loadDesign, serializeDesign, setStretchNotch, stretchNotchOn, validateDesign, type Design } from "../src/core/index.js";
import { example } from "../src/scenarios/examples.js";
import { readStl } from "./stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const volume = (d: Design) => generate(d).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);

// Bits and drivers: A (c1, c7) | B (c2) in front, D (c4) | E (c5) behind; d1 parts A | B and D | E, the
// wall across parts A | D and B | E, all four meeting at one crossing.
const AB = ["c7|c2"];
const DE = ["c4|c5"];
const AD = ["c1|c4", "c7|c4"];
const BE = ["c2|c5"];

/** The middle of the stretch `keys` names, along its wall. */
function middle(d: Design, keys: string[]): number {
  const segs = layoutOf(d).segments.filter((s) => keys.includes(`${s.cells[0]}|${s.cells[1]}`));
  return (Math.min(...segs.map((s) => s.from)) + Math.max(...segs.map((s) => s.to))) / 2;
}

describe("stretch notches (#306)", () => {
  it("the four seams round a crossing each take a notch in their own middle, cut in both walls", () => {
    let d = example("Bits and drivers");
    const volumes = [volume(d)];
    for (const keys of [AB, DE, AD, BE]) {
      d = setStretchNotch(d, keys, {});
      volumes.push(volume(d));
    }
    // Each notch cut more away, none undone by the next.
    for (let k = 1; k < volumes.length; k++) expect(volumes[k]).toBeLessThan(volumes[k - 1] - 100);
    const g = generate(d);
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    const placed = g.layout.dividers.flatMap((v) => v.notches.map((n) => ({ ...n, id: v.id })));
    expect(placed).toHaveLength(4);
    for (const keys of [AB, DE, AD, BE]) {
      const n = placed.find((x) => x.on?.join() === keys.join())!;
      expect(n.along).toBeCloseTo(middle(d, keys), 6);
    }
    // Nothing on the dividers' own notches.
    expect(g.layout.dividers.every((v) => v.effectiveNotch === null)).toBe(true);
  });

  it.each(["chamfer", "round"] as const)("finishes the four notches round a crossing with a %s, every tile closed", (style) => {
    let d = example("Bits and drivers");
    for (const keys of [AB, DE, AD, BE]) d = setStretchNotch(d, keys, {});
    const flat = volume(d);
    d = { ...d, topEdge: { style, size: 0.6 } };
    const g = generate(d);
    expect(g.tiles.map((t) => readStl(t.stl)).map((s) => s.closed && s.nearDuplicates === 0)).toEqual(g.tiles.map(() => true));
    expect(volume(d)).toBeLessThan(flat);
  });

  it("turns off on its stretch only, and round-trips through the file", () => {
    let d = example("Bits and drivers");
    d = setStretchNotch(setStretchNotch(d, AB, {}), DE, { width: 30 });
    expect(stretchNotchOn(d, AB)).toEqual({ on: AB });
    d = setStretchNotch(d, AB, undefined);
    expect(stretchNotchOn(d, AB)).toBeUndefined();
    expect(d.stretchNotches).toEqual([{ width: 30, on: DE }]);
    expect(loadDesign(serializeDesign(d)).stretchNotches).toEqual(d.stretchNotches);
    // The last one off leaves no field behind.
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
