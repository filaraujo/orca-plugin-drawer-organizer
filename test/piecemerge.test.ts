// Two printed pieces sharing a full edge merge into one piece, every compartment kept (#219, #226);
// pieces that don't aren't offered it.
import { beforeAll, describe, expect, it } from "vitest";
import { equalParts, generate, initGeometry, innerRegion, isFree, isFreeWall, layoutOf, loadDesign, mergePieces, newDesign, planTileSeams, separateAt, separateLine, splitCell, tileSeams, type Design } from "../src/core/index.js";
import { pieceColors } from "../src/app/cellcolors.js";
import { TEMPLATES } from "../src/app/templates.js";
import { printedPieces, tileNames } from "../src/app/tilebar.js";
import { dragPieceWall, printedPieceWall } from "../src/app/dragstart.js";
import { seamMerge, tappableSeams } from "../src/app/seamjoin.js";
import { splitBy } from "../src/app/planactions.js";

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
const mm = (x: number) => Math.round(x * 1e6) / 1e6;
const cells = (d: Design) => new Map(layoutOf(d).compartments.filter((c) => !c.empty).map((c) => [c.id, { x: mm(c.x), y: mm(c.y), w: mm(c.w), d: mm(c.d) }]));
/** Merge across seam `wall` as the editor does: the printed pieces of the design as generated. */
const merge = (d: Design, wall: string, keepNeighbours = true) =>
  mergePieces(
    d.layout,
    innerRegion(d),
    d.wall,
    wall,
    printedPieces(d, generate(d)).map((p) => p.ids),
    keepNeighbours ? (layout) => planTileSeams({ ...d, layout }) : undefined,
  );
const piecesOf = (d: Design) => printedPieces(d, generate(d)).map((p) => [p.name, p.ids.join(",")]);

describe("merging across a split joins the whole pieces (#226)", () => {
  const spice = () => loadDesign(TEMPLATES.find((t) => t.name === "Spice rows")!.text);

  it("spice rows: C over A merge into one piece of four compartments, each its size; too big for the bed, d3 still joins (#231, #254)", () => {
    const d = spice();
    // The left column is too deep for the bed: the tile plan cuts it at d3, between c3 (A) and c4 (C).
    expect(piecesOf(d)).toEqual([["A", "c1,c3"], ["B", "c2,c6"], ["C", "c4,c5"], ["D", "c7,c8"]]);
    const next = merge(d, "d3");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    const r = generate(m);
    expect(layoutOf(m).problems).toEqual([]);
    // Every compartment as it was, none fused. 477 mm deep on a 246 mm bed, d3 joins all the same (#254),
    // and A's and C's own joins, d2 and d4, stay joins (#253): one tile, too big for the bed.
    expect(cells(m)).toEqual(cells(d));
    for (const id of ["d2", "d3", "d4"]) expect(r.layout.dividers.find((v) => v.id === id)).toMatchObject({ seam: false, seamMode: "off" });
    expect(r.seams.filter((s) => s.axis === "y" && s.span[0] < 1)).toEqual([]);
    expect(r.warnings).toEqual([{ kind: "tileTooLarge", tileId: expect.any(String) }]);
    // One piece, one letter: A, the front left; no E.
    expect(piecesOf(m)).toEqual([["A", "c1,c3,c4,c5"], ["B", "c2,c6"], ["C", "c7,c8"]]);
    const colors = pieceColors(m, r);
    expect(new Set(["c1", "c3", "c4", "c5"].map((id) => colors.get(id)))).toHaveProperty("size", 1);
    expect(colors.get("c1")).not.toEqual(colors.get("c2"));
    expect([...tileNames(m, r).values()].sort()).toEqual(["A.1", "B.1", "C.1"]);
  });

  it("the merged piece's seam offers no Merge; it survives saving", () => {
    const d = spice();
    const m = { ...d, layout: merge(d, "d3")! };
    expect(merge(m, "d3")).toBeNull();
    const back = loadDesign(JSON.stringify(m));
    expect(piecesOf(back)).toEqual(piecesOf(m));
  });

  it.each(["x", "y"] as const)("spice rows: a compartment of the merged piece split across %s stays in the piece, both parts", (axis) => {
    const d = spice();
    const m = { ...d, layout: merge(d, "d3")! };
    const s = { ...m, layout: splitCell(m.layout, "c4", axis, equalParts(2)) };
    expect(layoutOf(s).problems).toEqual([]);
    expect(piecesOf(s)).toEqual([["A", "c1,c3,c4,c5,c9"], ["B", "c2,c6"], ["C", "c7,c8"]]);
  });

  it.each([
    ["d3", [["A", "c1,c3"], ["B", "c2,c6"], ["C", "c4,c5"], ["D", "c7,c8"]]],
    ["d2", [["A", "c1"], ["B", "c2,c6"], ["C", "c3,c4,c5"], ["D", "c7,c8"]]],
    ["d4", [["A", "c1,c3,c4"], ["B", "c2,c6"], ["C", "c7,c8"], ["D", "c5"]]],
  ])("spice rows: Separate on %s inside the merged piece parts it there again", (id, pieces) => {
    const d = spice();
    const m = { ...d, layout: merge(d, "d3")! };
    const next = separateAt(m.layout, innerRegion(m), m.wall, id, undefined, tileSeams(generate(m).layout.dividers));
    expect(next).not.toBeNull();
    const s = { ...m, layout: next! };
    expect(layoutOf(s).problems).toEqual([]);
    expect(cells(s)).toEqual(cells(d));
    expect(piecesOf(s)).toEqual(pieces);
  });

  it("spice rows: Separate on a joined line (d2 then d5) parts the merged piece its first divider cuts too", () => {
    const d = spice();
    const m = { ...d, layout: merge(d, "d3")! };
    // d2 (left column) and d5 (right column) stand in line; d5, the last, is in piece B, not the merged one.
    const next = separateLine(m.layout, innerRegion(m), m.wall, ["d2", "d5"], undefined, tileSeams(generate(m).layout.dividers));
    expect(next).not.toBeNull();
    const s = { ...m, layout: next! };
    expect(layoutOf(s).problems).toEqual([]);
    expect(piecesOf(s).map(([, ids]) => ids)).toEqual(expect.arrayContaining(["c1", "c3,c4,c5", "c2"]));
  });

  it("spice rows: a merged compartment made a gap parts the merged piece where it no longer meets", () => {
    const d = spice();
    const m = { ...d, layout: merge(d, "d3")! };
    // c3 emptied: c1 no longer meets c4 and c5, though all three keep the key.
    const layout = JSON.parse(JSON.stringify(m.layout).replace('"id":"c3",', '"id":"c3","empty":true,'));
    const g = { ...m, layout };
    expect(layoutOf(g).problems).toEqual([]);
    expect(layoutOf(g).compartments.find((c) => c.id === "c3")!.empty).toBe(true);
    const ids = piecesOf(g).map(([, x]) => x);
    expect(ids).toEqual(expect.arrayContaining(["c1", "c4,c5"]));
    expect(ids).not.toContain("c1,c4,c5");
  });

  it("merges the pieces either side of a seam set on; too big for the bed as one, it joins all the same (#254)", () => {
    const d = column();
    const next = merge(d, "d1");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(d));
    expect(generate(m).layout.dividers.find((v) => v.id === "d1")).toMatchObject({ seam: false, seamMode: "off" });
    expect(piecesOf(m).map(([, ids]) => ids)).toContain("cB,cF");
  });

  it("merges on a free layout too", () => {
    const d = column();
    // cG's back wall dragged: the root goes free.
    const p = printedPieceWall(d, generate(d).layout.dividers, ["cG"], { axis: "y", high: true })!;
    const free = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line - 20)! };
    expect(isFree(free.layout)).toBe(true);
    const wall = layoutOf(free).segments.find((s) => s.cells.includes("cF") && s.cells.includes("cB"))!.dividerId;
    const next = merge(free, wall);
    expect(next).not.toBeNull();
    const m = { ...free, layout: next! };
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(free));
    expect(piecesOf(m).map(([, ids]) => ids)).toContain("cB,cF");
    // 363 mm deep as one, the wall between them joins all the same (#254).
    expect(generate(m).layout.dividers.find((v) => v.id === wall)!.seam).toBe(false);
  });

  it("pieces that don't share a full edge don't merge", () => {
    const d = column();
    // F is 122.3 deep, G 200: the wall between the columns runs past both.
    expect(merge(d, "d2")).toBeNull();
  });
});

describe("merging two pieces that fit the bed as one joins the wall between them (#231)", () => {
  /** Two 240 × 120 pieces, cP in front of cQ, parted by the seam d1 set on: 240 × 241.6 inside, one bed. */
  const pair = (): Design => {
    const d = newDesign("p", { w: 240 + 2 * 1.6 + 2 * 1, d: 2 * 120 + 1.6 + 2 * 1.6 + 2 * 1.5, h: 40 }, { w: 256, d: 256 });
    d.wall = 1.6;
    d.layout = { kind: "split", axis: "y", children: [{ kind: "cell", id: "cP" }, { kind: "cell", id: "cQ" }], dividers: [{ id: "d1", at: { mm: 120 }, seam: "on" }] };
    return d;
  };

  it("one piece, one tile, one card and letter; d1 a joined wall; compartments keep their sizes", () => {
    const d = pair();
    expect(piecesOf(d)).toEqual([["A", "cP"], ["B", "cQ"]]);
    expect(generate(d).tiles).toHaveLength(2);
    const m = { ...d, layout: merge(d, "d1")! };
    const r = generate(m);
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(d));
    expect(r.layout.dividers.find((v) => v.id === "d1")).toMatchObject({ seam: false, seamMode: "off" });
    expect(r.seams).toEqual([]);
    expect(r.tiles).toHaveLength(1);
    expect(piecesOf(m)).toEqual([["A", "cP,cQ"]]);
    const colors = pieceColors(m, r);
    expect(colors.get("cP")).toEqual(colors.get("cQ"));
    expect([...tileNames(m, r).values()]).toEqual(["A.1"]);
  });

  it("Separate on the joined wall splits the piece again (#227)", () => {
    const d = pair();
    const m = { ...d, layout: merge(d, "d1")! };
    const next = separateAt(m.layout, innerRegion(m), m.wall, "d1", undefined, tileSeams(generate(m).layout.dividers));
    expect(next).not.toBeNull();
    const s = { ...m, layout: next! };
    expect(layoutOf(s).problems).toEqual([]);
    expect(cells(s)).toEqual(cells(d));
    expect(generate(s).layout.dividers.find((v) => v.id === "d1")).toMatchObject({ seam: true, seamMode: "on" });
    expect(piecesOf(s)).toEqual([["A", "cP"], ["B", "cQ"]]);
  });

  it("on a free layout too: the wall between two free pieces becomes a joined divider of one", () => {
    const d = pair();
    const p = printedPieceWall(d, generate(d).layout.dividers, ["cQ"], { axis: "y", high: true })!;
    const free = { ...d, layout: dragPieceWall(d.layout, innerRegion(d), d.wall, p, p.line - 20)! };
    expect(isFree(free.layout)).toBe(true);
    const wall = layoutOf(free).segments.find((s) => s.cells.includes("cP") && s.cells.includes("cQ"))!.dividerId;
    expect(isFreeWall(free.layout, wall)).toBe(true);
    const m = { ...free, layout: merge(free, wall)! };
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(free));
    expect(isFreeWall(m.layout, wall)).toBe(false);
    expect(generate(m).layout.dividers.find((v) => v.id === wall)).toMatchObject({ seam: false, seamMode: "off" });
    expect(piecesOf(m).map(([, ids]) => ids)).toEqual(["cP,cQ"]);
  });
});

describe("a legacy notched compartment along a seam (#219)", () => {
  it("no merge across a seam with several pieces on one side", () => {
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
    expect(merge(d, "d1")).toBeNull();
  });
});

describe("a tap selects a seam where Join or Merge applies (#224)", () => {
  const seamOf = (d: Design, id: string) => generate(d).layout.dividers.find((v) => v.id === id)!;
  const taps = (d: Design) => tappableSeams(d, generate(d)).map(({ v, cells }) => [v.id, [...cells].sort().join("|")]);

  it("a seam between pieces sharing a full edge offers Merge; one between pieces that don't, none", () => {
    const d = column();
    expect(seamMerge(d, generate(d), seamOf(d, "d1"))).not.toBeNull();
    expect(seamMerge(d, generate(d), seamOf(d, "d3"))).not.toBeNull();
    expect(seamMerge(d, generate(d), seamOf(d, "d2"))).toBeNull();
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
    expect(seamMerge(d, generate(d), seamOf(d, "d1"))).not.toBeNull();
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

describe("separating a piece splits only that piece (#227)", () => {
  const spice = () => loadDesign(TEMPLATES.find((t) => t.name === "Spice rows")!.text);
  /** Separate as the editor does: the tile plan's auto seams, kept where the new plan would drop them. */
  const separate = (d: Design, ids: string[]) =>
    separateLine(d.layout, innerRegion(d), d.wall, ids, undefined, tileSeams(generate(d).layout.dividers), (layout) => planTileSeams({ ...d, layout }));

  it.each(TEMPLATES.map((t) => [t.name, t.text]))("%s: planTileSeams finds the auto seams generate() cuts, at every Separate too", (_, text) => {
    const d = loadDesign(text);
    const same = (x: Design) => expect(planTileSeams(x)).toEqual(tileSeams(generate(x).layout.dividers));
    same(d);
    for (const v of layoutOf(d).dividers) {
      const next = separateAt(d.layout, innerRegion(d), d.wall, v.id, undefined, tileSeams(generate(d).layout.dividers));
      if (next) same({ ...d, layout: next });
    }
  });

  it("planTileSeams matches generate() on a merged piece, divider parts and a free layout", () => {
    const d = spice();
    same({ ...d, layout: merge(d, "d3")! });
    const c = column();
    const p = printedPieceWall(c, generate(c).layout.dividers, ["cG"], { axis: "y", high: true })!;
    const free = { ...c, layout: dragPieceWall(c.layout, innerRegion(c), c.wall, p, p.line - 20)! };
    expect(isFree(free.layout)).toBe(true);
    same(free);
    // A wall cut at crossings with a seam of its own on one part (#188).
    const parts = loadDesign(TEMPLATES.find((t) => t.name === "Junk drawer")!.text);
    const v = layoutOf(parts).dividers.find((x) => layoutOf(parts).segments.filter((q) => q.dividerId === x.id).length > 1)!;
    const seg = layoutOf(parts).segments.find((q) => q.dividerId === v.id)!;
    const one = separateAt(parts.layout, innerRegion(parts), parts.wall, v.id, [`${seg.cells[0]}|${seg.cells[1]}`], tileSeams(generate(parts).layout.dividers));
    if (one) same({ ...parts, layout: one });
    function same(x: Design) {
      expect(planTileSeams(x)).toEqual(tileSeams(generate(x).layout.dividers));
    }
  });

  it("spice rows: Separate inside B (d5) makes its front compartment a piece; D keeps its compartments, letter and colour", () => {
    const d = spice();
    const before = pieceColors(d, generate(d));
    const next = separate(d, ["d5"]);
    expect(next).not.toBeNull();
    const s = { ...d, layout: next! };
    expect(layoutOf(s).problems).toEqual([]);
    expect(cells(s)).toEqual(cells(d));
    // B parts into c2 and c6; D (c7, c8) as it was: c6 never joins c7.
    expect(piecesOf(s).map(([, x]) => x).sort()).toEqual(["c1,c3", "c2", "c4,c5", "c6", "c7,c8"]);
    const after = pieceColors(s, generate(s));
    for (const id of ["c1", "c3", "c4", "c5", "c7", "c8", "c2"]) expect(after.get(id)).toEqual(before.get(id));
  });

  it("spice rows: Separate inside D (d7) leaves B as it was", () => {
    const d = spice();
    const s = { ...d, layout: separate(d, ["d7"])! };
    expect(layoutOf(s).problems).toEqual([]);
    const ids = piecesOf(s).map(([, x]) => x);
    expect(ids).toEqual(expect.arrayContaining(["c2,c6", "c7", "c8", "c1,c3", "c4,c5"]));
  });

  /** The dividers set on (seam "on") in a layout. */
  const setOn = (d: Design) => generate(d).layout.dividers.filter((v) => v.seamMode === "on").map((v) => v.id).sort();

  it("spice rows: only the seam the new plan drops is set on; the others stay auto (#206)", () => {
    const d = spice();
    expect(setOn(d)).toEqual([]);
    const s = { ...d, layout: separate(d, ["d5"])! };
    // d1 the piece's own tile seam (#206); d6 parts B from D, and the new plan would move it to d7. d3 stays auto.
    expect(setOn(s)).toEqual(["d1", "d5", "d6"]);
    expect(tileSeams(generate(s).layout.dividers)).toEqual([{ id: "d3" }]);
  });

  it("cutlery tray: Separate on d5 sets on the fewest seams that keep its neighbours", () => {
    const d = loadDesign(TEMPLATES.find((t) => t.name === "Cutlery tray")!.text);
    expect(piecesOf(d).map(([, x]) => x).sort()).toEqual(["c1", "c2,c3", "c4,c5,c6", "c7"]);
    const s = { ...d, layout: separate(d, ["d5"])! };
    expect(piecesOf(s).map(([, x]) => x).sort()).toEqual(["c1", "c2,c3", "c4,c5", "c6", "c7"]);
    // d1 the piece's own tile seam (#206); d3 because without it the plan parts c2 from c3 and puts c3 with c4, c5.
    expect(setOn(s)).toEqual(["d1", "d3", "d5"]);
    const without = separateAt(d.layout, innerRegion(d), d.wall, "d5", undefined, tileSeams(generate(d).layout.dividers));
    const w = { ...d, layout: without! };
    expect(setOn(w)).toEqual(["d1", "d5"]);
    expect(piecesOf(w).map(([, x]) => x)).toContain("c3,c4,c5");
  });

  it("refuses Separate when a neighbour's seam can't be kept, rather than shifting it unnoticed", () => {
    const d = spice();
    // A plan that drops a seam no pin can bring back.
    const next = separateLine(d.layout, innerRegion(d), d.wall, ["d5"], undefined, [...tileSeams(generate(d).layout.dividers), { id: "d99" }], () => []);
    expect(next).toBeNull();
  });
});

describe("merging two pieces keeps the neighbours' seams (#233)", () => {
  /** One row, 200 | 40 | 40 | 200 mm, too wide for the bed: c0 parted from c1 by the seam d0 set on, the tile plan cutting at d2. */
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
  const seams = (d: Design) => generate(d).layout.dividers.filter((v) => v.seam).map((v) => v.id);

  it("c0 onto c1,c2: joined, the plan would cut at d1 and take c2 into c3's piece; c3 stays alone; d0 and c1,c2's join d1 both joined, too big for the bed (#253)", () => {
    const d = row();
    expect(piecesOf(d).map(([, ids]) => ids)).toEqual(["c0", "c1,c2", "c3"]);
    expect(seams(d)).toEqual(["d0", "d2"]);
    // Without the neighbours' seams kept, the joined wall moves c3's seam from d2 to d1.
    const moved = { ...d, layout: merge(d, "d0", false)! };
    expect(seams(moved)).toEqual(["d1"]);
    expect(piecesOf(moved).map(([, ids]) => ids)).not.toContain("c3");

    const next = merge(d, "d0");
    expect(next).not.toBeNull();
    const m = { ...d, layout: next! };
    expect(layoutOf(m).problems).toEqual([]);
    expect(cells(m)).toEqual(cells(d));
    // d0 is joined, and c1,c2's join d1 stays a join (#253), set Joined: the merged piece is one
    // tile, too big for the bed. c3's seam stays at d2.
    const r = generate(m);
    expect(r.layout.dividers.find((v) => v.id === "d0")).toMatchObject({ seam: false, seamMode: "off" });
    expect(r.layout.dividers.find((v) => v.id === "d1")).toMatchObject({ seam: false, seamMode: "off" });
    expect(seams(m)).toEqual(["d2"]);
    expect(piecesOf(m)).toEqual([["A", "c0,c1,c2"], ["B", "c3"]]);
    expect([...tileNames(m, r).values()]).toEqual(["A.1", "B.1"]);
    expect(r.warnings.map((w) => w.kind)).toEqual(["tileTooLarge"]);
  });

  it("the editor's Merge keeps them too", () => {
    const d = row();
    const r = generate(d);
    const next = seamMerge(d, r, r.layout.dividers.find((v) => v.id === "d0")!);
    expect(next).not.toBeNull();
    expect(piecesOf({ ...d, layout: next! }).map(([, ids]) => ids)).toEqual(["c0,c1,c2", "c3"]);
  });

  it("the merged piece's widest compartment split into columns: one piece of four, the new wall Joined, no new seam", () => {
    const d = row();
    const m = { ...d, layout: merge(d, "d0")! };
    // The bar's Split into columns, as the editor runs it.
    const s = { ...m, layout: splitBy(m, "c0", "x", { mode: "equal", n: 2 }).next()! };
    expect(layoutOf(s).problems).toEqual([]);
    expect(piecesOf(s)).toEqual([["A", "c0,c1,c2,c4"], ["B", "c3"]]);
    expect(generate(s).layout.dividers.find((v) => v.id === "d3")).toMatchObject({ seam: false, seamMode: "off" });
    expect(seams(s)).toEqual(["d2"]);
  });

  it("a split outside a merged piece leaves its new wall Auto", () => {
    const d = row();
    const s = { ...d, layout: splitBy(d, "c3", "x", { mode: "equal", n: 2 }).next()! };
    expect(generate(s).layout.dividers.find((v) => v.id === "d3")).toMatchObject({ seamMode: "auto" });
  });
});
