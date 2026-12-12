// Merged pieces' inner walls that don't line up meet the joined wall as T-joints; merges chain (#234).
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, mergePieces, newDesign, planTileSeams, type Design } from "../src/core/index.js";
import { printedPieces } from "../src/app/tilebar.js";

beforeAll(async () => {
  await initGeometry();
});

const mm = (x: number) => Math.round(x * 1e6) / 1e6;
const cells = (d: Design) => new Map(layoutOf(d).compartments.filter((c) => !c.empty).map((c) => [c.id, { x: mm(c.x), y: mm(c.y), w: mm(c.w), d: mm(c.d) }]));
const merge = (d: Design, wall: string) =>
  mergePieces(d.layout, innerRegion(d), d.wall, wall, printedPieces(d, generate(d)).map((p) => p.ids), (layout) => planTileSeams({ ...d, layout }));
const piecesOf = (d: Design) => printedPieces(d, generate(d)).map((p) => p.ids.join(","));

describe("joined walls (#234)", () => {
  /** Left piece cL0 | cL1 split at x 40, right piece cR0 | cR1 split at x 70, the seam d0 between them. */
  const offset = (): Design => {
    const d = newDesign("m", { w: 120, d: 2 * 80 + 1.6 + 2 * 1.6 + 3, h: 40 }, { w: 256, d: 256 });
    d.wall = 1.6;
    d.layout = {
      kind: "split",
      axis: "y",
      children: [
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cL0" }, { kind: "cell", id: "cL1" }], dividers: [{ id: "dL", at: { mm: 40 } }] },
        { kind: "split", axis: "x", children: [{ kind: "cell", id: "cR0" }, { kind: "cell", id: "cR1" }], dividers: [{ id: "dR", at: { mm: 70 } }] },
      ],
      dividers: [{ id: "d0", at: { mm: 80 }, seam: "on" }],
    };
    return d;
  };

  it("walls that don't line up meet the joined wall as T-joints; sizes kept, one tile (scenario 2)", () => {
    const d = offset();
    expect(piecesOf(d)).toEqual(["cL0,cL1", "cR0,cR1"]);
    const next = merge(d, "d0");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    const r = generate(m);
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(d));
    expect(r.layout.dividers.find((v) => v.id === "d0")).toMatchObject({ seam: false, seamMode: "off" });
    expect(r.tiles).toHaveLength(1);
    expect(printedPieces(m, r).map((p) => [...p.ids].sort())).toEqual([["cL0", "cL1", "cR0", "cR1"]]);
  });

  /** Three pieces front to back: cA, cB, cC, seams d0 and d1. */
  const stack = (): Design => {
    const d = newDesign("m", { w: 120, d: 3 * 50 + 2 * 1.6 + 2 * 1.6 + 3, h: 40 }, { w: 256, d: 256 });
    d.wall = 1.6;
    d.layout = {
      kind: "split",
      axis: "y",
      children: [{ kind: "cell", id: "cA" }, { kind: "cell", id: "cB" }, { kind: "cell", id: "cC" }],
      dividers: [
        { id: "d0", at: { mm: 50 }, seam: "on" },
        { id: "d1", at: { mm: 101.6 }, seam: "on" },
      ],
    };
    return d;
  };

  it("chained merges (A + B, then with the back piece) give two joined walls, all compartments kept (scenario 4)", () => {
    const d = stack();
    expect(piecesOf(d)).toEqual(["cA", "cB", "cC"]);
    const ab = { ...d, layout: merge(d, "d0")! };
    expect(piecesOf(ab)).toEqual(["cA,cB", "cC"]);
    const next = merge(ab, "d1");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    const r = generate(m);
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(d));
    for (const id of ["d0", "d1"]) expect(r.layout.dividers.find((v) => v.id === id)).toMatchObject({ seam: false, seamMode: "off" });
    expect(r.tiles).toHaveLength(1);
    expect(piecesOf(m)).toEqual(["cA,cB,cC"]);
  });
});
