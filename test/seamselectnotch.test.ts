import { describe, expect, it } from "vitest";
import { dividerHeight, fittedNotch, generate, initGeometry, layoutOf, loadDesign, newDesign, seamNotchToStretches, seamSpans, serializeDesign, setNotch, setStretchNotch, splitCell, stretchNotchOn, type Design, type LayoutNode } from "../src/core/index.js";
import { notchNote } from "../src/app/notchnote.js";
import { planActions } from "../src/app/planactions.js";
import { hitAt } from "../src/app/plan.js";
import { planInput } from "../src/app/planinput.js";
import { seamTapTargets, stretchLinesUp, tappableSeams } from "../src/app/seamjoin.js";
import { pieceOf, printedPieces, withTileNames } from "../src/app/tilebar.js";
import { readStl } from "./support/stl-reader.js";

await initGeometry();

/**
 * The design of #560: piece A (three columns c1, c5, c6) with C (c3) behind it across the auto seam d2, B (c2) and D (c4)
 * beside them across a wall seam in two walls, d7 (A | B) and d11 (A | D, C | D). No two pieces across it share a full edge.
 */
function leftTop(): Design {
  const cell = (id: string) => ({ kind: "cell" as const, id });
  const columns: LayoutNode = { kind: "split", axis: "x", children: [cell("c1"), cell("c5"), cell("c6")], dividers: [{ id: "d9", at: { ratio: 1 / 3 } }, { id: "d10", at: { ratio: 2 / 3 } }] };
  const layout: LayoutNode = {
    kind: "split",
    axis: "x",
    children: [{ kind: "split", axis: "y", children: [columns, cell("c3")], dividers: [{ id: "d2", at: { mm: 174.9 } }] }, cell("c2"), cell("c4")],
    dividers: [],
    free: [
      { x0: 6, y0: 6, x1: 184.1, y1: 323 },
      { x0: 184.1, y0: 6, x1: 259, y1: 78.9 },
      { x0: 184.1, y0: 78.9, x1: 259, y1: 323 },
    ],
    walls: [
      { id: "d7", cells: ["c1", "c2"] },
      { id: "d11", cells: ["c1", "c4"] },
      { id: "d8", cells: ["c2", "c4"] },
    ],
    gaps: [],
  };
  const d = newDesign("Left Top", { w: 266, d: 330, h: 70 }, { w: 256, d: 256 });
  return loadDesign(
    serializeDesign({
      ...d,
      bedMargin: 2,
      clearance: { x: 0.5, y: 0.5, z: 0 },
      tileGap: 0.2,
      wall: 6,
      seamWall: "full",
      floor: 3,
      cornerRadius: 3,
      dividerDrop: 15,
      defaultNotch: { width: 50, depthRatio: 0.2, shape: "u", lip: 10 },
      junction: { style: "round", size: 2 },
      scoop: 0,
      topEdge: { style: "round", size: 0.6 },
      layout,
    }),
  );
}

const AD = ["c6|c4"];
const CD = ["c3|c4"];

describe("a wall seam where Join and Merge don't apply (#560)", () => {
  const d = leftTop();
  const r = withTileNames(d, generate(d));
  const taps = tappableSeams(d, r);

  it("the design is the one of the issue: four pieces, the walls between them all seams", () => {
    expect(printedPieces(d, r).map((p) => p.ids.join()).sort()).toEqual(["c1,c5,c6", "c2", "c3", "c4"]);
    expect(r.layout.dividers.filter((v) => v.seam).map((v) => v.id).sort()).toEqual(["d11", "d2", "d7", "d8"]);
  });

  it("is still tapped: whole between two pieces, by stretch between more", () => {
    expect(taps.map((t) => [t.v.id, t.stretch])).toEqual([
      ["d2", undefined],
      ["d7", undefined],
      ["d11", AD],
      ["d11", CD],
      ["d8", undefined],
    ]);
  });

  it("a press anywhere along it selects the seam there", () => {
    const all = printedPieces(d, r);
    const p = planInput(d, r, null, { seamTaps: seamTapTargets(taps, (id) => pieceOf(all, id)?.name ?? "") });
    const select = (y: number) => {
      const hit = hitAt(p, { x: 184.1, y });
      return hit?.kind === "seam" ? hit.select : undefined;
    };
    expect(select(40)).toEqual({ kind: "divider", id: "d7" });
    expect(select(130)).toEqual({ kind: "divider", id: "d11", stretch: AD });
    expect(select(250)).toEqual({ kind: "divider", id: "d11", stretch: CD });
  });

  it("a seam with one piece on both sides is no wall seam to select", () => {
    const pieces = [["c1", "c5", "c6", "c2"], ["c3"], ["c4"]];
    expect(tappableSeams(d, r, layoutOf(d), pieces).map((t) => t.v.id)).not.toContain("d7");
  });

  it("no pair of its pieces shares a full edge", () => {
    const d11 = r.layout.dividers.find((v) => v.id === "d11")!;
    expect([AD, CD].map((stretch) => stretchLinesUp(d, r, d11, stretch))).toEqual([false, false]);
  });

  it("shows Join as not available, with the reason", () => {
    for (const selection of [{ kind: "divider", id: "d7" }, { kind: "divider", id: "d11", stretch: AD }, { kind: "divider", id: "d11", stretch: CD }] as const) {
      const [join] = planActions(d, r, selection);
      expect(join).toMatchObject({ key: "join", why: "Edges don’t line up. Match them first." });
    }
  });
});

describe("a seam notch beside one compartment (#560)", () => {
  const notches = (d: Design, id: string) => generate(d).layout.dividers.find((v) => v.id === id)!;
  const mm = (v: number) => Math.round(v * 100) / 100;
  const mid = (d: Design, key: string) => {
    const s = layoutOf(d).segments.find((x) => `${x.cells[0]}|${x.cells[1]}` === key)!;
    return mm((s.facing[0] + s.facing[1]) / 2);
  };

  it("A | C: a notch per A column, C holding all three, each tile closed", () => {
    const d = leftTop();
    const cut = { ...d, layout: setNotch(d.layout, "d2", { width: 20 }) };
    const g = generate(cut);
    const v = g.layout.dividers.find((x) => x.id === "d2")!;
    expect(v.notches.map((n) => mm(n.along))).toEqual(["c1|c3", "c5|c3", "c6|c3"].map((key) => mid(cut, key)));
    expect(v.notchesOff).toBeUndefined();
    expect(notchNote(v, layoutOf(cut).segments)).toBeUndefined();
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
    const plain = generate(d).tiles.reduce((a, t) => a + readStl(t.stl).volume, 0);
    expect(g.tiles.reduce((a, t) => a + readStl(t.stl).volume, 0)).toBeLessThan(plain - 100);
  });

  it("a divider in C that meets the seam inside A's middle column: that column takes none, left and right keep theirs", () => {
    const d = leftTop();
    const split = { ...d, layout: setNotch(splitCell(d.layout, "c3", "x", [{ ratio: 0.5 }]), "d2", { width: 20 }) };
    const added = layoutOf(split).compartments.find((c) => !["c1", "c2", "c3", "c4", "c5", "c6"].includes(c.id))!.id;
    const v = notches(split, "d2");
    expect(v.notches.map((n) => mm(n.along))).toEqual([mid(split, "c1|c3"), mid(split, `c6|${added}`)]);
  });

  it("the wall seam beside them: B's and C's lengths take a notch, A | D none, since a wall meets it inside both", () => {
    let d = leftTop();
    d = { ...d, layout: setNotch(d.layout, "d7", { width: 20 }) };
    d = setStretchNotch(setStretchNotch(d, AD, { width: 20 }), CD, { width: 20 });
    const g = generate(d);
    const [d7, d11] = ["d7", "d11"].map((id) => g.layout.dividers.find((v) => v.id === id)!);
    // Centred on B's own length, 6 to 75.9: the wall runs on to 81.9, into the corner with the B | D seam.
    expect(d7.notches.map((n) => mm(n.along))).toEqual([40.95]);
    expect(d11.notches.map((n) => [n.on, mm(n.along)])).toEqual([[CD, mid(d, "c3|c4")]]);
    const segments = layoutOf(d).segments;
    expect(notchNote(d11, segments, AD, AD)).toBe("Left out: a divider from the other side meets the seam inside every compartment here.");
    expect(notchNote(d11, segments, CD, CD)).toBeUndefined();
    expect(g.tiles.every((t) => readStl(t.stl).closed)).toBe(true);
  });
});

describe("a new notch on a wall between free pieces (#560)", () => {
  it("fits the compartment, not the wall's run into the corner: the widest that fits B is cut, not left out", () => {
    const d = leftTop();
    const laid = layoutOf(d);
    const [span] = seamSpans("d7", laid.segments);
    expect([span.from, span.to].map((v) => Math.round(v * 100) / 100)).toEqual([6, 75.9]);
    const box = laid.dividers.find((v) => v.id === "d7")!;
    const notch = fittedNotch(d, dividerHeight(d, box.height), span.to - span.from);
    const v = generate({ ...d, layout: setNotch(d.layout, "d7", notch) }).layout.dividers.find((x) => x.id === "d7")!;
    expect(v.notches).toHaveLength(1);
    expect(v.notchesOff).toBeUndefined();
  });
});

describe("a seam's own notch once it parts more than two pieces (#560)", () => {
  // C | D's wall, d11, carries a notch of its own, as one set while it parted just two pieces would.
  const d = leftTop();
  const whole = { ...d, layout: setNotch(d.layout, "d11", { width: 20 }) };
  const cuts = (x: Design) => generate(x).layout.dividers.find((v) => v.id === "d11")!.notches.map((n) => Math.round(n.along * 100) / 100);

  it("moves onto its stretches, the same notches cut, so each stretch can change its own", () => {
    const moved = seamNotchToStretches(whole, "d11", [AD, CD]);
    expect(layoutOf(moved).dividers.find((v) => v.id === "d11")!.notch).toBeUndefined();
    expect([AD, CD].map((keys) => stretchNotchOn(moved, keys))).toEqual([{ width: 20, on: AD }, { width: 20, on: CD }]);
    expect(cuts(moved)).toEqual(cuts(whole));
    expect(cuts(whole)).toHaveLength(1);
    expect(cuts(setStretchNotch(moved, CD, undefined))).toEqual([]);
  });

  it("leaves a stretch's own notch as it is, and a seam without one alone", () => {
    const own = setStretchNotch(whole, CD, { width: 30 });
    expect(stretchNotchOn(seamNotchToStretches(own, "d11", [AD, CD]), CD)).toEqual({ width: 30, on: CD });
    expect(seamNotchToStretches(d, "d11", [AD, CD])).toBe(d);
  });
});
