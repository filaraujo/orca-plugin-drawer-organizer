import { describe, expect, it } from "vitest";
import { planSplit, splitPreview } from "../src/app/split.js";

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

  it("equal parts too small to use say how many fit", () => {
    // (60 + 1.6) / (5 + 1.6) = 9.3 → 9 parts fit.
    expect(planSplit(60, T, { mode: "equal", n: 12 }).error).toBe("Up to 9 parts.");
    expect(planSplit(40, T, { mode: "equal", n: 7 }).error).toBe("Up to 6 parts.");
  });

  it("an equal count outside 2–12 or not whole is an error", () => {
    for (const n of [1, 13, 2.5, NaN]) expect(planSplit(L, T, { mode: "equal", n }).error).toBe("2 to 12 parts.");
  });

  it("at mm: the first part in mm and what is left for the other", () => {
    const p = planSplit(L, T, { mode: "mm", mm: 40 });
    expect(p.positions).toEqual([{ mm: 40 }]);
    expect(p.parts[1]).toBeCloseTo(58.4, 6);
  });

  it("at mm too close to the far wall says the most it can be", () => {
    expect(planSplit(L, T, { mode: "mm", mm: 96 }).error).toBe("Up to 93.4 mm.");
  });

  it("at mm too close to the near wall says the least it can be", () => {
    expect(planSplit(L, T, { mode: "mm", mm: 2 }).error).toBe("At least 5 mm.");
  });

  it("at mm typed for the second part measures from the far wall", () => {
    const p = planSplit(L, T, { mode: "mm", mm: 40, fromEnd: true });
    expect(p.positions).toEqual([{ mm: 58.4 }]);
    expect(p.parts[0]).toBeCloseTo(58.4, 6);
    expect(p.parts[1]).toBeCloseTo(40, 6);
    expect(planSplit(L, T, { mode: "mm", mm: 96, fromEnd: true }).error).toBe("Up to 93.4 mm.");
  });

  it("at mm blank gives the range", () => {
    expect(planSplit(L, T, { mode: "mm", mm: NaN }).error).toBe("Between 5 and 93.4 mm.");
  });

  it("ratio a:b shares the free space", () => {
    const p = planSplit(L, T, { mode: "ratio", text: " 3 : 5 " });
    expect(p.positions).toEqual([{ ratio: 3 / 8 }]);
    expect(p.parts[0]).toBeCloseTo(36.9, 6);
    expect(p.parts[1]).toBeCloseTo(61.5, 6);
  });

  it("a ratio side takes a comma for the decimal point, as the other boxes do", () => {
    expect(planSplit(L, T, { mode: "ratio", text: "1,5:1" }).positions).toEqual([{ ratio: 0.6 }]);
  });

  it("a ratio side that isn't a number above 0 is an error", () => {
    for (const text of ["abc", "1:0", "3", "-1:2"]) {
      expect(planSplit(L, T, { mode: "ratio", text }).error).toBe("Use numbers above 0.");
    }
  });
});

describe("splitPreview", () => {
  // A 100 × 50 compartment at (10, 20).
  const cell = { x: 10, y: 20, w: 100, d: 50 };

  it("columns: divider centrelines across the width", () => {
    const p = splitPreview(cell, T, "x", { mode: "equal", n: 2 });
    expect(p?.axis).toBe("x");
    expect(p?.centres).toEqual([60]);
  });

  it("rows: divider centrelines across the depth, for the same spec (#101)", () => {
    const p = splitPreview(cell, T, "y", { mode: "equal", n: 2 });
    expect(p?.axis).toBe("y");
    expect(p?.centres).toEqual([45]);
    expect(p?.cell).toEqual(cell);
  });

  it("a spec that fits one way but not the other previews only that way", () => {
    // A 60 mm first part fits in 100 mm, not in 50.
    expect(splitPreview(cell, T, "x", { mode: "mm", mm: 60 })?.centres).toEqual([70.8]);
    expect(splitPreview(cell, T, "y", { mode: "mm", mm: 60 })).toBeNull();
  });
});
