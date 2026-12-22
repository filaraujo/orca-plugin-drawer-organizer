import { beforeAll, describe, expect, it, vi } from "vitest";
import * as core from "../src/core/index.js";
import { generate, initGeometry, innerRegion, mergePieces, newDesign, planTileSeams, type Design, type LayoutNode, type TileSeam } from "../src/core/index.js";
import { printedPieces } from "../src/app/tilebar.js";
import { seamMerge, tappableSeams } from "../src/app/seamjoin.js";

let injected: TileSeam | undefined;
vi.mock("../src/core/index.js", async (orig) => {
  const real = await orig<typeof core>();
  return {
    ...real,
    planTileSeams: (d: Design) => {
      const seams = real.planTileSeams(d);
      return injected && JSON.stringify(d.layout).includes('"piece"') ? [...seams, injected] : seams;
    },
  };
});

beforeAll(async () => {
  await initGeometry();
});

function row(): Design {
  const ws = [200, 40, 40, 200];
  const d = newDesign("m", { w: ws.reduce((a, b) => a + b, 0) + 3 * 1.6 + 2 * 1.6 + 2 * 1, d: 120 + 2 * 1.6 + 3, h: 40 }, { w: 256, d: 256 });
  d.wall = 1.6;
  d.layout = {
    kind: "split",
    axis: "x",
    children: ws.map((_, i) => ({ kind: "cell" as const, id: `c${i}` })),
    dividers: [
      { id: "d0", at: { mm: 200 }, seam: "on" },
      { id: "d1", at: { mm: 241.6 } },
      { id: "d2", at: { mm: 283.2 } },
    ],
  };
  return d;
}

describe("Merge refused where a neighbour's seam would move (#233)", () => {
  it("a seam whose Merge is refused is still tappable, for its notch (#560)", () => {
    const d = row();
    const r = generate(d);
    const v = (id: string) => r.layout.dividers.find((x) => x.id === id)!;
    injected = undefined;
    expect(tappableSeams(d, r).map((x) => x.v.id)).toEqual(["d0", "d2"]);
    injected = { id: "d0" };
    try {
      expect(seamMerge(d, r, v("d2"))).toBeNull();
      expect(tappableSeams(d, r).map((x) => x.v.id)).toEqual(["d0", "d2"]);
    } finally {
      injected = undefined;
    }
  });

  it("a cut on a divider the layout before the merge doesn't have counts as a neighbour's", () => {
    const d = row();
    const r = generate(d);
    const pieces = printedPieces(d, r).map((p) => p.ids);
    const m = (layout: LayoutNode) => ({ ...d, layout });
    const merge = () => mergePieces(d.layout, innerRegion(d), d.wall, "d2", pieces, (l) => planTileSeams(m(l)));
    injected = undefined;
    expect(merge()).not.toBeNull();
    injected = { id: "d9" };
    try {
      expect(merge()).toBeNull();
    } finally {
      injected = undefined;
    }
  });
});
