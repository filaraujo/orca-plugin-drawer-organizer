// What a press on the plan lands on (#274): hitAt, the plan's pointer handler's own.
import { beforeAll, describe, expect, it } from "vitest";
import { generate, initGeometry, innerRegion, layoutOf, planPieces, type Design } from "../src/core/index.js";
import { hitAt, type Selection } from "../src/app/plan.js";
import { stretchSpan } from "../src/app/planhit.js";
import { planInput } from "../src/app/planinput.js";
import { pieceWallLine, tileSeamIds } from "../src/app/dragstart.js";
import { seamTapTargets, tappableSeams } from "../src/app/seamjoin.js";
import { pieceOf, printedPieces, withTileNames } from "../src/app/tilebar.js";
import { example } from "../src/scenarios/examples.js";
import { enable, separate, splitEqual, tray } from "../src/scenarios/scenario.js";

beforeAll(() => initGeometry());

/** The plan's input for `d`, as the editor gives it: its seam taps, and the selected compartment's piece's grips (left, right, front, back). */
function input(d: Design, selection: Selection = null) {
  const r = withTileNames(d, generate(d));
  const all = printedPieces(d, r);
  const seamTaps = seamTapTargets(tappableSeams(d, r), (id) => pieceOf(all, id)?.name ?? "");
  const piece = selection?.kind === "cell" ? planPieces(layoutOf(d), new Set(tileSeamIds(r.layout.dividers))).find((p) => p.ids.includes(selection.id)) : undefined;
  const pieceWalls = piece
    ? (["x", "y"] as const).flatMap((axis) => {
        const p = piece.rect;
        const [lo, hi] = axis === "x" ? [p.x, p.x + p.w] : [p.y, p.y + p.d];
        const [a, b] = axis === "x" ? [p.y, p.y + p.d] : [p.x, p.x + p.w];
        return [false, true].map((high) => ({ axis, line: pieceWallLine(p, innerRegion(d), d.wall, { axis, high }), probe: high ? hi - d.wall / 2 : lo + d.wall / 2, a, b }));
      })
    : [];
  return planInput(d, r, selection, { seamTaps, pieceWalls });
}

const divider = (p: ReturnType<typeof input>, id: string) => p.dividers.find((v) => v.id === id)!;

describe("hitAt (#274)", () => {
  it("a press on a wall takes the wall, whole", () => {
    const p = input(splitEqual(tray(240, 180), "c1", "x", 2));
    const d1 = divider(p, "d1");
    expect(hitAt(p, { x: d1.x + d1.w / 2, y: 90 })).toEqual({ kind: "divider", id: "d1" });
    // Within its hit zone, beside the line.
    expect(hitAt(p, { x: d1.x + d1.w / 2 + 3, y: 90 })).toEqual({ kind: "divider", id: "d1" });
  });

  it("a press on empty space, a compartment's floor, takes nothing", () => {
    const p = input(splitEqual(tray(240, 180), "c1", "x", 2));
    expect(hitAt(p, { x: 50, y: 90 })).toBeNull();
  });

  it("a piece's wall grip over a tappable seam: the grip, a tap on it selecting the seam (#224)", () => {
    const d = enable(splitEqual(tray(240, 180), "c1", "x", 2), "d1");
    const p = input(d, { kind: "cell", id: "c1" });
    const right = p.pieceWalls![1];
    expect(right).toMatchObject({ axis: "x" });
    expect(hitAt(p, { x: right.line, y: 90 })).toEqual({ kind: "pieceWall", index: 1, seam: { kind: "divider", id: "d1" } });
    // Its left wall is the drawer's: a grip, nothing to select.
    const left = p.pieceWalls![0];
    expect(hitAt(p, { x: left.line, y: 90 })).toEqual({ kind: "pieceWall", index: 0, seam: null });
    // Nothing selected, no grips: the seam's line, a tap there selecting it.
    const bare = input(d);
    const d1 = divider(bare, "d1");
    expect(hitAt(bare, { x: d1.x + d1.w / 2, y: 90 })).toEqual({ kind: "seam", id: "d1", select: { kind: "divider", id: "d1" } });
  });

  it("a seam that parts more than two pieces: a tap selects the stretch pressed (#259), nothing between", () => {
    const d = separate(example("Spice rows"), "d5");
    const p = input(d);
    const d1 = divider(p, "d1");
    const stretch = ["c4|c7", "c5|c8"];
    const [a, b] = stretchSpan(p.segments, "d1", stretch)!;
    const vertical = d1.axis === "x";
    const c = vertical ? d1.x + d1.w / 2 : d1.y + d1.d / 2;
    const at = (along: number) => (vertical ? { x: c, y: along } : { x: along, y: c });
    expect(hitAt(p, at((a + b) / 2))).toEqual({ kind: "seam", id: "d1", select: { kind: "divider", id: "d1", stretch } });
    // Elsewhere on the seam's line: taken, but a tap selects nothing (#214).
    const [lo, hi] = vertical ? [d1.y, d1.y + d1.d] : [d1.x, d1.x + d1.w];
    const off = a - lo > hi - b ? (lo + a) / 2 : (b + hi) / 2;
    expect(hitAt(p, at(off))).toEqual({ kind: "seam", id: "d1", select: null });
  });

  it("a stretch no longer on the seam has no span", () => {
    const p = input(separate(example("Spice rows"), "d5"));
    expect(stretchSpan(p.segments, "d1", ["zz|zz"])).toBeUndefined();
  });
});
