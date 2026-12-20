import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf, setNotch, splitCell, type Design } from "../src/core/index.js";
import { notchesAt } from "../src/core/design.js";
import { plainDesign } from "./support/designs.js";
import { readStl } from "./support/stl-reader.js";

beforeAll(async () => {
  await initGeometry();
});

const volume = (d: Design) => generate(d).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);

/** A column wall d1 with d2 butting into it `stemAt` mm into the right column; d1's middle is at 73.5. */
function tee(stemAt: number): Design {
  const d = plainDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: stemAt }]);
  return d;
}

describe("a notch on a T (#302)", () => {
  it("is left out, the divider cut nowhere, and the divider says why", () => {
    const d = tee(70);
    const plain = volume(d);
    d.layout = setNotch(d.layout, "d1", {});
    const g = generate(d);
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    expect(volume(d)).toBeCloseTo(plain, 6);
    const d1 = g.layout.dividers.find((v) => v.id === "d1")!;
    expect(d1.notches).toEqual([]);
    expect(d1.notchesOff).toEqual([{}]);
  });

  it("stays when the butting divider is clear of it, with nothing said", () => {
    const d = tee(88);
    d.layout = setNotch(d.layout, "d1", {});
    const d1 = generate(d).layout.dividers.find((v) => v.id === "d1")!;
    expect(d1.notches).toHaveLength(1);
    expect(d1.notchesOff).toBeUndefined();
  });

  it("is left out where the butting divider's doubled seam walls reach it, though its plain wall would not", () => {
    const d = tee(87.5);
    d.tileGap = 2;
    d.layout = setNotch(d.layout, "d1", {});
    const laid = layoutOf(d);
    expect(notchesAt(d, laid).placed.get("d1")).toHaveLength(1);
    const seamed = notchesAt(d, laid, new Set(["d2"]));
    expect(seamed.placed.get("d1")).toBeUndefined();
    expect(seamed.off.get("d1")).toHaveLength(1);
  });
});
