import { beforeAll, describe, expect, it } from "vitest";
import { fittedNotch, generate, initGeometry, layoutOf, notchSpan, setNotch, splitCell, type Design } from "../src/core/index.js";
import { dividerNotch, NOTCH_FIT } from "../src/core/design.js";
import { plainDesign } from "./support/designs.js";

beforeAll(async () => {
  await initGeometry();
});

/** Three columns in a 184 mm box, the right one split front to back: d3 is about 58.5 mm long. */
function columns(): Design {
  const d = plainDesign("fit", { w: 184, d: 360, h: 50 }, { w: 256, d: 256 });
  d.defaultNotch = { width: 50, depthRatio: 0.2, shape: "u", lip: 10 };
  d.layout = splitCell(d.layout, "c1", "x", [{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
  d.layout = splitCell(d.layout, "c3", "y", [{ mm: 200 }]);
  return d;
}

describe("a notch added to a short divider (#452)", () => {
  it("is narrowed to a whole-mm width that fits, and builds", () => {
    const d = columns();
    const v = layoutOf(d).dividers.find((x) => x.id === "d3")!;
    const h = generate(d).layout.dividers.find((x) => x.id === "d3")!.effectiveHeight;
    const notch = fittedNotch(d, h, v.w);
    expect(notch.width).toBeLessThan(50);
    expect(Number.isInteger(notch.width)).toBe(true);
    expect(notchSpan(dividerNotch(d, h, notch)!)).toBeLessThanOrEqual(v.w * NOTCH_FIT);
    expect(notchSpan(dividerNotch(d, h, { width: notch.width! + 1 })!)).toBeGreaterThan(v.w * NOTCH_FIT);
    d.layout = setNotch(d.layout, "d3", notch);
    expect(generate(d).layout.dividers.find((x) => x.id === "d3")!.notches).toHaveLength(1);
  });

  it("follows Design on a divider long enough for it", () => {
    const d = columns();
    const v = layoutOf(d).dividers.find((x) => x.id === "d1")!;
    const h = generate(d).layout.dividers.find((x) => x.id === "d1")!.effectiveHeight;
    expect(fittedNotch(d, h, v.d)).toEqual({});
  });

  it("on a divider too short for 80 %, takes the widest that still builds", () => {
    const d = columns();
    const notch = fittedNotch(d, 48, 2.3);
    expect(notch).toEqual({ width: 1 });
    const span = notchSpan(dividerNotch(d, 48, notch)!);
    expect(span).toBeGreaterThan(2.3 * NOTCH_FIT);
    expect(span).toBeLessThan(2.3);
  });
});
