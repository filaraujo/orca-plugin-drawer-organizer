import { describe, expect, it } from "vitest";
import { planSplit } from "../src/app/split.js";

// A 100 mm compartment, 1.6 mm dividers.
const L = 100;
const T = 1.6;

describe("planSplit", () => {
  it("equal parts: ratio positions, each part's inner size", () => {
    const p = planSplit(L, T, { mode: "equal", n: 3 });
    expect(p.error).toBeUndefined();
    expect(p.positions).toEqual([{ ratio: 1 / 3 }, { ratio: 2 / 3 }]);
    expect(p.parts).toHaveLength(3);
    p.parts.forEach((x) => expect(x).toBeCloseTo(32.2667, 3));
  });

  it("equal parts too small to use is an error", () => {
    expect(planSplit(L, T, { mode: "equal", n: 17 }).error).toMatch(/5 mm/);
  });

  it("at mm: the first part in mm and what is left for the other", () => {
    const p = planSplit(L, T, { mode: "mm", mm: 40 });
    expect(p.positions).toEqual([{ mm: 40 }]);
    expect(p.parts[1]).toBeCloseTo(58.4, 6);
  });

  it("at mm outside 5 mm of either wall is an error giving the range", () => {
    expect(planSplit(L, T, { mode: "mm", mm: 96 }).error).toBe("Use a value between 5 and 93.4 mm.");
    expect(planSplit(L, T, { mode: "mm", mm: NaN }).error).toBe("Use a value between 5 and 93.4 mm.");
  });

  it("ratio a:b shares the free space", () => {
    const p = planSplit(L, T, { mode: "ratio", text: " 3 : 5 " });
    expect(p.positions).toEqual([{ ratio: 3 / 8 }]);
    expect(p.parts[0]).toBeCloseTo(36.9, 6);
    expect(p.parts[1]).toBeCloseTo(61.5, 6);
  });

  it("a ratio that isn't two positive numbers is an error", () => {
    for (const text of ["abc", "1:0", "3", "-1:2"]) {
      expect(planSplit(L, T, { mode: "ratio", text }).error).toBe("Use two numbers like 3:5.");
    }
  });
});
