import Module from "manifold-3d/manifold.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { buildCove, carvedCove, steppedCove, type CoveBand } from "../src/core/cove.js";

type Wasm = Awaited<ReturnType<typeof Module>>;
type Outline = InstanceType<Wasm["CrossSection"]>;
type Solid = InstanceType<Wasm["Manifold"]>;

let wasm: Wasm;
beforeAll(async () => {
  wasm = await Module();
  wasm.setup();
});

const owned: { delete(): void }[] = [];
const own = <T extends { delete(): void }>(o: T) => (owned.push(o), o);
afterEach(() => owned.splice(0).forEach((o) => o.delete()));

const box = (x0: number, y0: number, x1: number, y1: number) => own(own(wasm.CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]));
const less = (a: Outline, b: Outline) => own(a.subtract(b));
const both = (a: Outline, b: Outline) => own(a.add(b));
const none = () => own(box(0, 0, 1, 1).offset(-1));

const OPTIONS = { bottom: 0, clear: 0.001, overlap: 0.25 };
const shape = (s: Solid) => {
  const { min, max } = s.boundingBox();
  return { volume: +s.volume().toFixed(4), box: [...min, ...max].map((v) => +v.toFixed(4)) };
};
/** The kernel, counting the faces it is asked to triangulate. */
const counting = () => {
  const count = { faces: 0 };
  const triangulate: Wasm["triangulate"] = (...args) => (count.faces++, wasm.triangulate(...args));
  return { kernel: { ...wasm, triangulate }, count };
};

describe("buildCove: outlines one inside the next", () => {
  const cases: [string, () => { footprint: Outline; bands: CoveBand[] }, number][] = [
    [
      "a block with a stepped hollow",
      () => ({
        footprint: box(0, 0, 20, 20),
        bands: [
          { outline: box(4, 4, 16, 16), top: 1 },
          { outline: box(2, 2, 18, 18), top: 2 },
        ],
      }),
      800 - 144 - 256,
    ],
    [
      "a floor with a post standing on it",
      () => ({
        footprint: less(box(0, 0, 30, 30), box(13, 13, 17, 17)),
        bands: [
          { outline: less(box(3, 3, 27, 27), box(10, 10, 20, 20)), top: 1 },
          { outline: less(box(1, 1, 29, 29), box(12, 12, 18, 18)), top: 2 },
        ],
      }),
      2 * (900 - 16) - (576 - 100) - (784 - 36),
    ],
    [
      "a floor too small for the lowest band",
      () => ({
        footprint: both(box(0, 0, 20, 20), box(30, 0, 36, 6)),
        bands: [
          { outline: box(5, 5, 15, 15), top: 1 },
          { outline: both(box(2, 2, 18, 18), box(32, 2, 34, 4)), top: 2 },
        ],
      }),
      2 * (400 + 36) - 100 - (256 + 4),
    ],
    [
      "no floor left at the lowest band",
      () => ({
        footprint: box(0, 0, 20, 20),
        bands: [
          { outline: none(), top: 1 },
          { outline: box(2, 2, 18, 18), top: 2 },
        ],
      }),
      800 - 256,
    ],
  ];

  it.each(cases)("builds %s as one mesh, the solid the carved one is", (_, make, volume) => {
    const { footprint, bands } = make();
    const stepped = steppedCove(wasm, own, footprint, bands, OPTIONS);
    expect(stepped).toBeDefined();
    expect(stepped!.volume()).toBeCloseTo(volume, 4);
    expect(shape(stepped!)).toEqual(shape(carvedCove(wasm, own, footprint, bands, OPTIONS)));
    expect(shape(buildCove(wasm, own, footprint, bands, OPTIONS))).toEqual(shape(stepped!));
  });

  it("stitches a face whose rings pair off, and leaves the others to the kernel", () => {
    const [paired, post, small] = cases.map(([, make]) => {
      const { kernel, count } = counting();
      const { footprint, bands } = make();
      expect(steppedCove(kernel, own, footprint, bands, OPTIONS)).toBeDefined();
      return count.faces;
    });
    expect([paired, post]).toEqual([0, 0]);
    expect(small).toBe(2);
  });

  it("keeps the outlines' own points and the kernel's own tolerance, not a float32 mesh's", () => {
    const footprint = box(0.1, 0.1, 300.3, 200.7);
    const bands = [
      { outline: box(4.3, 4.3, 296.1, 196.9), top: 0.7 },
      { outline: box(2.2, 2.2, 298.2, 198.6), top: 1.9 },
    ];
    const stepped = steppedCove(wasm, own, footprint, bands, { ...OPTIONS, bottom: 0.3 })!;
    const carved = carvedCove(wasm, own, footprint, bands, { ...OPTIONS, bottom: 0.3 });
    expect(Math.fround(300.3)).not.toBe(300.3);
    expect(stepped.boundingBox()).toEqual(carved.boundingBox());
    expect(stepped.volume()).toBeCloseTo(carved.volume(), 9);
    expect(stepped.tolerance()).toBeCloseTo(carved.tolerance(), 12);
  });

  it("carves a mesh the kernel refuses, reporting each phase once", () => {
    const { footprint, bands } = cases[0][1]();
    class Refusing extends wasm.Mesh {
      constructor(options: ConstructorParameters<Wasm["Mesh"]>[0]) {
        super({ ...options, triVerts: options.triVerts.slice(3) });
      }
    }
    const phases: string[] = [];
    const cove = buildCove({ ...wasm, Mesh: Refusing }, own, footprint, bands, { ...OPTIONS, lap: (phase) => void phases.push(phase) });
    expect(shape(cove)).toEqual(shape(carvedCove(wasm, own, footprint, bands, OPTIONS)));
    expect(phases).toEqual(["scoopUnion", "scoopCarve"]);
  });

  it("reports the mesh, then the solid", () => {
    const phases: string[] = [];
    const { footprint, bands } = cases[0][1]();
    buildCove(wasm, own, footprint, bands, { ...OPTIONS, lap: (phase) => void phases.push(phase) });
    expect(phases).toEqual(["scoopUnion", "scoopCarve"]);
  });
});

describe("buildCove: outlines not strictly one inside the next", () => {
  type Sides = [number, number, number, number];
  const cases: [string, Sides, Sides, number][] = [
    ["sharing two sides with the next", [2, 2, 12, 12], [2, 2, 14, 14], 800 - 100 - 144],
    ["crossing the next", [2, 2, 12, 12], [8, 8, 18, 18], 800 - 100 * 1.25 - 100 + 16 * 0.25],
    ["reaching the footprint's edge", [4, 4, 16, 16], [2, 2, 20, 18], 800 - 144 - 288],
  ];
  it.each(cases)("carves an outline %s", (_, lower, upper, volume) => {
    const footprint = box(0, 0, 20, 20);
    const bands = [
      { outline: box(...lower), top: 1 },
      { outline: box(...upper), top: 2 },
    ];
    const phases: string[] = [];
    expect(steppedCove(wasm, own, footprint, bands, OPTIONS)).toBeUndefined();
    const cove = buildCove(wasm, own, footprint, bands, { ...OPTIONS, lap: (phase) => void phases.push(phase) });
    expect(cove.volume()).toBeCloseTo(volume, 4);
    expect(shape(cove)).toEqual(shape(carvedCove(wasm, own, footprint, bands, OPTIONS)));
    expect(phases).toEqual(["scoopUnion", "scoopCarve"]);
  });
});
