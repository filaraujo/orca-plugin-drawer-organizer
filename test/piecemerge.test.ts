// Two pieces sharing a full edge merge into one compartment (#219); pieces that don't aren't offered it.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, isFree, layoutOf, mergePieces, newDesign, type Design } from "../src/core/index.js";
import { dragPieceWall, printedPieceWall } from "../src/app/dragstart.js";
import { seamMerge, tappableSeams } from "../src/app/seamjoin.js";

beforeAll(async () => {
  await initGeometry();
});

/** Left column: cF (151.5 × 122.3) in front of cB (151.5 × 240.6), parted by the seam d1; right: cG in front of cH, seam d3; d2 a seam between the columns. */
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
const cells = (d: Design) => new Map(layoutOf(d).compartments.map((c) => [c.id, c]));

describe("merging two pieces (#219)", () => {
  it("F and B stacked, the same width, merge into one 151.5 × (122.3 + wall + 240.6) compartment", () => {
    const d = column();
    expect(cells(d).get("cF")).toMatchObject({ w: expect.closeTo(151.5, 6), d: expect.closeTo(122.3, 6) });
    expect(cells(d).get("cB")).toMatchObject({ w: expect.closeTo(151.5, 6), d: expect.closeTo(240.6, 6) });
    const next = mergePieces(d.layout, innerRegion(d), d.wall, "d1");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    expect(layoutOf(m).problems).toEqual([]);
    const merged = layoutOf(m).compartments.filter((c) => !c.empty && c.x < 151.5);
    expect(merged).toHaveLength(1);
    expect(merged[0].w).toBeCloseTo(151.5, 6);
    expect(merged[0].d).toBeCloseTo(122.3 + d.wall + 240.6, 6);
    expect(layoutOf(m).dividers.some((v) => v.id === "d1")).toBe(false);
  });

  it("merges on a free layout too", () => {
    const d = column();
    // cG's back wall dragged: the root goes free.
    const p = printedPieceWall(d, generate(d).layout.dividers, ["cG"], { axis: "y", high: true })!;
    const free = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line - 20)! };
    expect(isFree(free.layout)).toBe(true);
    const laid = layoutOf(free);
    const wall = laid.segments.find((s) => s.cells.includes("cF") && s.cells.includes("cB"))!.dividerId;
    const next = mergePieces(free.layout, innerRegion(free), free.wall, wall);
    expect(next).not.toBeNull();
    const m = { ...free, layout: next! };
    expect(layoutOf(m).problems).toEqual([]);
    const merged = layoutOf(m).compartments.filter((c) => !c.empty && c.x < 151.5);
    expect(merged).toHaveLength(1);
    expect(merged[0].d).toBeCloseTo(122.3 + d.wall + 240.6, 6);
  });

  it("pieces that don't share a full edge don't merge", () => {
    const d = column();
    // F is 122.3 deep, G 200: the wall between the columns runs past both.
    expect(mergePieces(d.layout, innerRegion(d), d.wall, "d2")).toBeNull();
  });
});

describe("an auto seam the tile plan cuts (#219)", () => {
  it("F and B parted by an auto seam merge too; the merged compartment gets a floor seam", () => {
    const d = column();
    const split = d.layout.kind === "split" ? d.layout : null;
    const col = split!.children[0];
    if (col.kind === "split") col.dividers[0] = { id: "d1", at: { mm: 122.3 } };
    const g = generate(d);
    expect(g.layout.dividers.find((v) => v.id === "d1")!.seam).toBe(true);
    const next = mergePieces(d.layout, innerRegion(d), d.wall, "d1");
    expect(next).not.toBeNull();
    const merged = { ...d, layout: next! };
    expect(layoutOf(merged).problems).toEqual([]);
    expect(generate(merged).seams.some((s) => s.kind === "forced")).toBe(true);
  });
});

describe("a legacy notched compartment along a seam (#219)", () => {
  it("no merge across a seam with several stretches", () => {
    // Left: cX | cA over cB merged into cA (#182), an L; right: cC over cD. d1 runs cA|cC twice and cA|cD.
    const d = newDesign("m", { w: 300, d: 300, h: 40 }, { w: 256, d: 256 });
    d.layout = {
      kind: "split",
      axis: "x",
      children: [
        {
          kind: "split",
          axis: "y",
          children: [
            { kind: "split", axis: "x", children: [{ kind: "cell", id: "cX" }, { kind: "cell", id: "cA" }], dividers: [{ id: "d3", at: { mm: 60 } }] },
            { kind: "cell", id: "cB", into: "cA" },
          ],
          dividers: [{ id: "d2", at: { mm: 100 } }],
        },
        { kind: "split", axis: "y", children: [{ kind: "cell", id: "cC" }, { kind: "cell", id: "cD" }], dividers: [{ id: "d4", at: { mm: 150 }, seam: "on" }] },
      ],
      dividers: [{ id: "d1", at: { mm: 150 }, seam: "on" }],
    };
    const laid = layoutOf(d);
    expect(laid.compartments.find((c) => c.id === "cA")!.parts).toBeTruthy();
    expect(laid.segments.filter((s) => s.dividerId === "d1").length).toBeGreaterThan(1);
    expect(mergePieces(d.layout, innerRegion(d), d.wall, "d1")).toBeNull();
  });
});

describe("a tap selects a seam where Join or Merge applies (#224)", () => {
  const seamOf = (d: Design, id: string) => generate(d).layout.dividers.find((v) => v.id === id)!;
  const taps = (d: Design) => tappableSeams(d, generate(d).layout.dividers).map(({ v, cells }) => [v.id, [...cells].sort().join("|")]);

  it("a seam between pieces sharing a full edge offers Merge; one between pieces that don't, none", () => {
    const d = column();
    expect(seamMerge(d, seamOf(d, "d1"))).not.toBeNull();
    expect(seamMerge(d, seamOf(d, "d3"))).not.toBeNull();
    expect(seamMerge(d, seamOf(d, "d2"))).toBeNull();
  });

  it("seams set on are tappable, each named by the compartments either side", () => {
    expect(Object.fromEntries(taps(column()))).toMatchObject({ d1: "cB|cF", d3: "cG|cH" });
  });

  it("an auto seam between pieces sharing a full edge is tappable: Merge applies", () => {
    const d = column();
    const col = d.layout.kind === "split" ? d.layout.children[0] : null;
    if (col?.kind === "split") col.dividers[0] = { id: "d1", at: { mm: 122.3 } };
    expect(seamOf(d, "d1").seam).toBe(true);
    expect(seamOf(d, "d1").seamMode).not.toBe("on");
    expect(seamMerge(d, seamOf(d, "d1"))).not.toBeNull();
    expect(Object.fromEntries(taps(d))).toMatchObject({ d1: "cB|cF" });
  });

  it("an auto seam between pieces that don't share a full edge isn't tappable", () => {
    const d = column();
    if (d.layout.kind === "split") d.layout.dividers[0] = { id: "d2", at: { mm: 151.5 } };
    expect(seamOf(d, "d2").seam).toBe(true);
    expect(seamOf(d, "d2").seamMode).not.toBe("on");
    expect(taps(d).map(([id]) => id)).not.toContain("d2");
  });
});
