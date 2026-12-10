import { beforeAll, describe, expect, it } from "vitest";
import { seamButtonAt } from "../src/app/plan.js";
import { seamsWithButtons } from "../src/app/seamjoin.js";
import { generate, initGeometry, newDesign, planPieces, layoutOf, type Design } from "../src/core/index.js";

beforeAll(async () => {
  await initGeometry();
});

// A seam button (#222) sits at the shared stretch's midpoint, moved 34 px off the piece's wall grip.
describe("seamButtonAt", () => {
  it("sits at the shared stretch's midpoint, clear of the grip", () => {
    expect(seamButtonAt({ a: 0, b: 100, grip: 150 }, 2)).toBe(50);
  });

  it("moves 34 px from the grip toward the longer side", () => {
    // Stretch 0..300, grip at 120, midpoint 150: 30 mm × 2 px = 60 px away, clear.
    expect(seamButtonAt({ a: 0, b: 300, grip: 120 }, 2)).toBe(150);
    // Grip at 140: 10 mm = 20 px from the midpoint, so 17 mm (34 px) past it toward the back.
    expect(seamButtonAt({ a: 0, b: 300, grip: 140 }, 2)).toBe(157);
    // Grip at 160: the front side is longer.
    expect(seamButtonAt({ a: 0, b: 300, grip: 160 }, 2)).toBe(143);
  });
});

/** Left column: cF in front of cB, seam d1; right: cG (deeper than cF) in front of cH, seam d3; d2 a seam between the columns. */
function column(): Design {
  const d = newDesign("m", { w: 151.5 + 100 + 2 * 1.6 + 2 * 1 + 1.6, d: 122.3 + 240.6 + 1.6 + 2 * 1.6 + 2 * 1.5, h: 40 }, { w: 256, d: 256 });
  d.wall = 1.6;
  d.layout = {
    kind: "split",
    axis: "x",
    children: [
      { kind: "split", axis: "y", children: [{ kind: "cell", id: "cF" }, { kind: "cell", id: "cB" }], dividers: [{ id: "d1", at: { mm: 122.3 }, seam: "on" }] },
      { kind: "split", axis: "y", children: [{ kind: "cell", id: "cG" }, { kind: "cell", id: "cH" }], dividers: [{ id: "d3", at: { mm: 200 }, seam: "on" }] },
    ],
    dividers: [{ id: "d2", at: { mm: 151.5 }, seam: "on" }],
  };
  return d;
}

/** The seams that get a button on the printed piece holding `cell`. */
function buttoned(d: Design, cell: string): string[] {
  const dividers = generate(d).layout.dividers;
  const seams = new Set(dividers.filter((v) => v.seam).map((v) => v.id));
  const piece = planPieces(layoutOf(d), seams).find((p) => p.ids.includes(cell))!;
  return seamsWithButtons(d, dividers, piece.ids).map((x) => x.v.id);
}

// A seam on the selected piece gets a button only where Join or Merge applies (#222).
describe("seamsWithButtons", () => {
  it("F gets one on the seam to B, the same width, not on the seam to G, edges that don't line up", () => {
    expect(buttoned(column(), "cF")).toEqual(["d1"]);
  });

  it("G gets one on the seam to H alone", () => {
    expect(buttoned(column(), "cG")).toEqual(["d3"]);
  });

  it("an auto seam the tile plan cuts gets one for Merge, Join being for seams set on", () => {
    const d = column();
    const split = d.layout.kind === "split" ? d.layout : null;
    const col = split!.children[0];
    if (col.kind === "split") col.dividers[0] = { id: "d1", at: { mm: 122.3 } };
    expect(generate(d).layout.dividers.find((v) => v.id === "d1")!.seam).toBe(true);
    expect(buttoned(d, "cF")).toEqual(["d1"]);
  });

});
