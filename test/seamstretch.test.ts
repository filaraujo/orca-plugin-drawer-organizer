import { describe, expect, it } from "vitest";
import { generate, initGeometry, layoutOf } from "../src/core/index.js";
import { stretchLinesUp, tappableSeams } from "../src/app/seamjoin.js";
import { planActions } from "../src/app/planactions.js";
import { printedPieces } from "../src/app/tilebar.js";
import { example } from "./scenarios/examples.js";
import { enable, separate, splitEqual, tray } from "./scenarios/scenario.js";

await initGeometry();

describe("seam stretches (#259)", () => {
  const d = separate(example("Spice rows"), "d5");

  it("the middle seam taps by stretch, Join applying only between D and E; B | C whole", () => {
    const r = generate(d);
    const taps = tappableSeams(d, r).map((x) => [x.v.id, x.stretch]);
    expect(taps).toContainEqual(["d5", undefined]);
    const d1 = taps.filter(([id]) => id === "d1").map(([, stretch]) => stretch as string[]);
    expect(d1).toContainEqual(["c4|c7", "c5|c8"]);
    expect(d1.length).toBeGreaterThan(1);
    const joins = d1.map((stretch) => planActions(d, r, { kind: "divider", id: "d1", stretch })[0].why === null);
    expect(joins.filter(Boolean)).toHaveLength(1);
    const v = r.layout.dividers.find((x) => x.id === "d1")!;
    expect(d1.map((stretch) => stretchLinesUp(d, r, v, stretch))).toEqual(joins);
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
