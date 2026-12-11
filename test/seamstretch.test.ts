// A seam set on that parts more than two pieces (#259): a tap selects its stretch between two of them.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf } from "../src/core/index.js";
import { tappableSeams } from "../src/app/seamjoin.js";
import { planActions } from "../src/app/planactions.js";
import { printedPieces } from "../src/app/tilebar.js";
import { example } from "../src/scenarios/examples.js";
import { enable, separate, splitEqual, tray } from "../src/scenarios/scenario.js";

beforeAll(() => initGeometry());

describe("seam stretches (#259)", () => {
  const d = separate(example("Spice rows"), "d5");

  it("the middle seam taps only between D and E; B | C whole", () => {
    const taps = tappableSeams(d, generate(d)).map((x) => [x.v.id, x.stretch]);
    expect(taps).toContainEqual(["d5", undefined]);
    expect(taps.filter(([id]) => id === "d1")).toEqual([["d1", ["c4|c7", "c5|c8"]]]);
  });

  it("Join on that stretch makes D and E one piece, the others as they were", () => {
    const r = generate(d);
    const [join] = planActions(d, r, { kind: "divider", id: "d1", stretch: ["c4|c7", "c5|c8"] });
    expect(join.label).toBe("Join");
    const next = join.next();
    expect(next).not.toBeNull();
    const after = { ...d, layout: next! };
    const groups = printedPieces(after, generate(after)).map((p) => [...p.ids].sort());
    expect(groups).toEqual(expect.arrayContaining([["c1", "c3"], ["c2"], ["c6"], ["c4", "c5", "c7", "c8"]]));
    expect(groups).toHaveLength(4);
    // A join behind (#259): no seam on the wall between D and E; the seam in front stays.
    const built = generate(after).layout;
    const seamOf = (low: string, high: string) => {
      const seg = layoutOf(after).segments.find((x) => x.cells[0] === low && x.cells[1] === high)!;
      return built.dividers.find((v) => v.id === seg.dividerId)!.seam;
    };
    expect([seamOf("c4", "c7"), seamOf("c5", "c8")]).toEqual([false, false]);
    expect([seamOf("c1", "c2"), seamOf("c3", "c6")]).toEqual([true, true]);
  });
});

describe("a stretch in the middle of a wall (#259 review)", () => {
  // 400 × 300, two columns of three rows, the row walls Split: the middle stretch of the column wall needs two flips.
  let d = splitEqual(splitEqual(splitEqual(tray(400, 300), "c1", "x", 2), "c1", "y", 3), "c2", "y", 3);
  for (const v of layoutOf(d).dividers.filter((x) => x.axis === "y")) d = enable(d, v.id);

  it("Join on c3 | c5 joins only that stretch: no seam there, the rest of the wall a seam", () => {
    const r = generate(d);
    const tap = tappableSeams(d, r).find((x) => x.stretch?.join() === "c3|c5");
    expect(tap).toBeDefined();
    const [join] = planActions(d, r, { kind: "divider", id: tap!.v.id, stretch: ["c3|c5"] });
    const next = join.next();
    expect(next).not.toBeNull();
    const after = { ...d, layout: next! };
    const built = generate(after).layout;
    const seamOf = (low: string, high: string) => {
      const seg = layoutOf(after).segments.find((x) => x.cells[0] === low && x.cells[1] === high)!;
      return built.dividers.find((v) => v.id === seg.dividerId)!.seam;
    };
    expect([seamOf("c1", "c2"), seamOf("c3", "c5"), seamOf("c4", "c6")]).toEqual([true, false, true]);
    const groups = printedPieces(after, generate(after)).map((p) => [...p.ids].sort());
    expect(groups).toContainEqual(["c3", "c5"]);
  });
});
