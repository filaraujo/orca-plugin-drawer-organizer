// The planner's piece model (#202): pieces own their walls, seams are two walls,
// a piece's wall moves on its own and leaves a gap, gaps fill or a neighbour grows.
import { beforeAll, describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import {
  MIN_GAP,
  MIN_PIECE_PART,
  joinNewCrossings,
  allRectangular,
  fillGap,
  generate,
  growOptions,
  growPiece,
  initGeometry,
  innerRegion,
  joinSeam,
  layoutOf,
  loadDesign,
  lineCrossings,
  lineLocked,
  mergeCells,
  moveDivider,
  mergeAt,
  movePieceWall,
  newDesign,
  pieceWallRange,
  pinLayout,
  planPieces,
  separateAt,
  setLineLock,
  setSeam,
  setSeamLock,
  seamLocked,
  splitCell,
  tileSeams,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { joinedTo, lockCrossings, moveWall, pieceWallOn, seamDividers, seamLockKind } from "../src/app/crossingmarks.js";
import { draggedPosition } from "../src/app/placement.js";

beforeAll(async () => {
  await initGeometry();
});

// Drawer 400×250: inner region x 1.6..396.4, y 1.6..246.4, walls 1.6.
const base = (): Design => newDesign("t", { w: 400, d: 250, h: 40 }, { w: 256, d: 256 });
const t = 1.6;

/** Red on the left (c1), a seam at 150; right of it Yellow front (c2) and Blue back (c3), a seam between them. */
function three(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 120 }]);
  d.layout = setSeam(setSeam(d.layout, "d1", "on"), "d2", "on");
  return d;
}
const withLayout = (d: Design, layout: LayoutNode | null): Design => {
  expect(layout).not.toBeNull();
  return { ...d, layout: layout! };
};
const pieceIds = (d: Design) =>
  planPieces(layoutOf(d))
    .map((p) => p.ids.slice().sort().join("+"))
    .sort();
const line = (d: Design, id: string) => {
  const v = layoutOf(d).dividers.find((x) => x.id === id)!;
  return v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
};

describe("pieces", () => {
  it("are the compartments joined by dividers that aren't seams", () => {
    const d = three();
    d.layout = splitCell(d.layout, "c3", "x", [{ ratio: 0.5 }]);
    expect(pieceIds(d)).toEqual(["c1", "c2", "c3+c4"]);
    expect(planPieces(layoutOf(d)).every((p) => p.rectangular)).toBe(true);
  });
});

describe("pinLayout", () => {
  it("keeps every other wall where it stands", () => {
    const d = three();
    const before = line(d, "d2");
    const pinned = pinLayout(d.layout, innerRegion(d), t, new Map([["d1", 200]]));
    const after = { ...d, layout: pinned };
    expect(line(after, "d1")).toBeCloseTo(200, 6);
    expect(line(after, "d2")).toBeCloseTo(before, 6);
  });
});

describe("moving a piece's wall", () => {
  it("leaves a gap behind and moves nothing else", () => {
    const d = three();
    const region = innerRegion(d);
    const seam = line(d, "d1");
    // Blue's left wall moves right by 40: a gap opens between Red and Blue.
    const next = withLayout(d, movePieceWall(d.layout, region, t, ["c3"], { axis: "x", high: false }, seam + 40));
    const laid = layoutOf(next);
    const gaps = laid.compartments.filter((c) => c.empty);
    expect(gaps).toHaveLength(1);
    expect(gaps[0].w).toBeCloseTo(40 - t, 6);
    // Red and Yellow didn't move.
    const c1 = laid.compartments.find((c) => c.id === "c1")!;
    const c2 = laid.compartments.find((c) => c.id === "c2")!;
    const was = layoutOf(d).compartments;
    expect(c1).toMatchObject(was.find((c) => c.id === "c1")!);
    expect(c2).toMatchObject(was.find((c) => c.id === "c2")!);
    expect(laid.compartments.find((c) => c.id === "c3")!.w).toBeCloseTo(was.find((c) => c.id === "c3")!.w - 40, 6);
  });

  it("stops at its neighbour and grows back into its gap", () => {
    const d = three();
    const region = innerRegion(d);
    const seam = line(d, "d1");
    // Red can't grow into Yellow and Blue.
    expect(movePieceWall(d.layout, region, t, ["c1"], { axis: "x", high: true }, seam + 20)).toBeNull();
    const opened = withLayout(d, movePieceWall(d.layout, region, t, ["c3"], { axis: "x", high: false }, seam + 40));
    // Blue grows back part way, then right up to Red: the gap closes.
    const part = withLayout(opened, movePieceWall(opened.layout, region, t, ["c3"], { axis: "x", high: false }, seam + 20));
    expect(layoutOf(part).compartments.find((c) => c.empty)!.w).toBeCloseTo(20 - t, 6);
    const closed = withLayout(part, movePieceWall(part.layout, region, t, ["c3"], { axis: "x", high: false }, seam + 1));
    expect(layoutOf(closed).compartments.some((c) => c.empty)).toBe(false);
    expect(layoutOf(closed).compartments.find((c) => c.id === "c3")!.w).toBeCloseTo(layoutOf(d).compartments.find((c) => c.id === "c3")!.w, 6);
  });

  it("comes off the drawer's wall too", () => {
    const d = three();
    const region = innerRegion(d);
    const next = withLayout(d, movePieceWall(d.layout, region, t, ["c1"], { axis: "x", high: false }, region.x + 30));
    const gap = layoutOf(next).compartments.find((c) => c.empty)!;
    expect(gap.x).toBeCloseTo(region.x, 6);
  });

  it("leaves a gap at least MIN_GAP wide, wall face to wall face", () => {
    const d = three();
    const region = innerRegion(d);
    const seam = line(d, "d1");
    const at = (to: number) => movePieceWall(d.layout, region, t, ["c3"], { axis: "x", high: false }, to);
    expect(at(seam + MIN_GAP + t - 0.01)).toBe(d.layout);
    const opened = withLayout(d, at(seam + MIN_GAP + t + 0.01));
    expect(layoutOf(opened).compartments.find((c) => c.empty)!.w).toBeCloseTo(MIN_GAP + 0.01, 6);
    // At the drawer's wall only one wall stands beside the gap.
    const edge = withLayout(d, movePieceWall(d.layout, region, t, ["c1"], { axis: "x", high: false }, region.x + MIN_GAP + t / 2 + 0.01));
    expect(layoutOf(edge).compartments.find((c) => c.empty)!.w).toBeCloseTo(MIN_GAP + 0.01, 6);
    expect(movePieceWall(d.layout, region, t, ["c1"], { axis: "x", high: false }, region.x + MIN_GAP + t / 2 - 0.01)).toBe(d.layout);
  });

  it("stops before a compartment of the piece gets under MIN_PIECE_PART", () => {
    const d = three();
    const region = innerRegion(d);
    const c3 = layoutOf(d).compartments.find((c) => c.id === "c3")!;
    const side = { axis: "x" as const, high: false };
    // Its right wall is the drawer's: the left one moving right leaves c3 3 mm wide.
    expect(movePieceWall(d.layout, region, t, ["c3"], side, c3.x + c3.w - 3 - t / 2)).toBeNull();
    const r = pieceWallRange(d.layout, region, t, ["c3"], side, line(d, "d1"));
    const far = withLayout(d, movePieceWall(d.layout, region, t, ["c3"], side, r.max));
    expect(layoutOf(far).compartments.find((c) => c.id === "c3")!.w).toBeGreaterThanOrEqual(MIN_PIECE_PART - 1e-6);
  });

  it("ignores a move shorter than the narrowest gap", () => {
    const d = three();
    expect(movePieceWall(d.layout, innerRegion(d), t, ["c3"], { axis: "x", high: false }, line(d, "d1") + MIN_GAP / 2)).toBe(d.layout);
  });

  it("finds how far it may go", () => {
    const d = three();
    const region = innerRegion(d);
    const r = pieceWallRange(d.layout, region, t, ["c3"], { axis: "x", high: false }, line(d, "d1"));
    expect(r.min).toBeCloseTo(line(d, "d1"), 1);
    expect(r.max).toBeGreaterThan(line(d, "d1") + 200);
    expect(r.max).toBeLessThan(region.x + region.w);
  });

  it("prints no tile for the gap", () => {
    const d = three();
    const next = withLayout(d, movePieceWall(d.layout, innerRegion(d), t, ["c3"], { axis: "x", high: false }, line(d, "d1") + 40));
    const r = generate(next);
    expect(r.layout.gaps).toHaveLength(1);
    expect(r.layout.compartments.some((c) => c.empty)).toBe(false);
    const g = r.layout.gaps[0];
    for (const tile of r.tiles) {
      const f = tile.footprint;
      const inside = f.x >= g.x - 1 && f.x + f.w <= g.x + g.w + 1 && f.y >= g.y - 1 && f.y + f.d <= g.y + g.d + 1;
      expect(inside).toBe(false);
    }
  });
});

describe("gaps", () => {
  const opened = () => {
    const d = three();
    return withLayout(d, movePieceWall(d.layout, innerRegion(d), t, ["c3"], { axis: "x", high: false }, line(d, "d1") + 40));
  };
  it("fill with a new piece", () => {
    const d = opened();
    const gap = layoutOf(d).compartments.find((c) => c.empty)!;
    const next = { ...d, layout: fillGap(d.layout, gap.id) };
    expect(pieceIds(next)).toContain(gap.id);
  });
  it("let a piece beside them grow over all of them", () => {
    const d = opened();
    const region = innerRegion(d);
    const gap = layoutOf(d).compartments.find((c) => c.empty)!;
    const options = growOptions(d.layout, region, t, gap.id);
    expect(options.map((o) => o.ids)).toEqual([["c3"]]);
    const grown = withLayout(d, growPiece(d.layout, region, t, gap.id, options[0]));
    expect(layoutOf(grown).compartments.some((c) => c.empty)).toBe(false);
  });
});

describe("seams and dividers", () => {
  it("join only where the pieces make a rectangle", () => {
    const d = three();
    const region = innerRegion(d);
    // Red and Yellow + Blue: Red spans both, so no rectangle.
    expect(joinSeam(d.layout, region, t, "d1")).toBeNull();
    const joined = withLayout(d, joinSeam(d.layout, region, t, "d2"));
    expect(pieceIds(joined)).toEqual(["c1", "c2+c3"]);
  });
  it("separate only where the divider runs across its piece", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 120 }]);
    const region = innerRegion(d);
    expect(separateAt(d.layout, region, t, "d2")).toBeNull();
    const parted = withLayout(d, separateAt(d.layout, region, t, "d1"));
    expect(pieceIds(parted)).toEqual(["c1", "c2+c3"]);
  });
  it("merge only two compartments", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 120 }]);
    const region = innerRegion(d);
    expect(mergeAt(d.layout, region, t, "d1")).toBeNull();
    const merged = withLayout(d, mergeAt(d.layout, region, t, "d2"));
    expect(layoutOf(merged).compartments).toHaveLength(2);
  });
  it("join clears the lock, so a seam made there again starts unlocked", () => {
    const d = three();
    const region = innerRegion(d);
    const locked = setSeamLock(d.layout, "d2", true);
    const joined = joinSeam(locked, region, t, "d2")!;
    expect(seamLocked(joined, "d2")).toBe(false);
    expect(seamLocked(separateAt(joined, region, t, "d2")!, "d2")).toBe(false);
  });
  it("lock and unlock", () => {
    const d = three();
    expect(seamLocked(d.layout, "d1")).toBe(false);
    expect(seamLocked(setSeamLock(d.layout, "d1", true), "d1")).toBe(true);
    expect(seamLocked(setSeamLock(setSeamLock(d.layout, "d1", true), "d1", false), "d1")).toBe(false);
  });
});

describe("a line's lock", () => {
  /** Two columns, each cut into front and back at the same depth: a crossing at their middle. */
  const grid = () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]);
    return d;
  };
  it("is locked by default, an in-line pair of splits too", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 100 }]);
    const before = d.layout;
    // The second split lines up with the first: a new crossing, joined.
    d.layout = joinNewCrossings(before, splitCell(d.layout, "c2", "y", [{ mm: 100 }]), innerRegion(d), t);
    const laid = layoutOf(d);
    expect(lineLocked(lineCrossings(d.layout, laid, ["d1"]), "x")).toBe(true);
    expect(lineLocked(lineCrossings(d.layout, laid, ["d2", "d3"]), "y")).toBe(true);
    // A crossing that was there already is left as it is.
    const again = joinNewCrossings(grid().layout, grid().layout, innerRegion(d), t);
    expect(lineLocked(lineCrossings(again, layoutOf({ ...d, layout: again }), ["d2"]), "y")).toBe(false);
  });

  it("runs through or breaks at its crossings", () => {
    const d = grid();
    const laid = layoutOf(d);
    const col = lineCrossings(d.layout, laid, ["d1"]);
    expect(col).toHaveLength(1);
    expect(lineLocked(col, "x")).toBe(true);
    const rows = lineCrossings(d.layout, laid, ["d2"]);
    expect(lineLocked(rows, "y")).toBe(false);
    // Locking the row joins it across: both run through.
    const locked = { ...d, layout: setLineLock(d.layout, rows, ["d2"], "y", true) };
    expect(lineLocked(lineCrossings(locked.layout, layoutOf(locked), ["d2"]), "y")).toBe(true);
    // Breaking the column: the row runs through, the column stops.
    const broken = { ...d, layout: setLineLock(d.layout, col, ["d1"], "x", false) };
    const after = lineCrossings(broken.layout, layoutOf(broken), ["d1"]);
    expect(lineLocked(after, "x")).toBe(false);
  });

  it("stays broken when the wall it crosses is dragged (#204)", () => {
    const d = grid();
    const region = innerRegion(d);
    const row = (layout: LayoutNode) => lineCrossings(layout, layoutOf({ ...d, layout }), ["d2"]);
    const locked = setLineLock(d.layout, row(d.layout), ["d2"], "y", true);
    const broken = setLineLock(locked, row(locked), ["d2"], "y", false);
    expect(lineLocked(row(broken), "y")).toBe(false);
    // Drag the column: the crossing moves with it, still the same one.
    const dragged = joinNewCrossings(broken, moveDivider(broken, "d1", { mm: 200 }), region, t);
    const [c] = row(dragged);
    expect(c.x).not.toBeCloseTo(row(broken)[0].x);
    expect(lineLocked(row(dragged), "y")).toBe(false);
  });
});

describe("an older design's notched compartment (#202 review)", () => {
  /** Left column: an L-shaped compartment (c1 merged with c3) round c4; right column c2 and c5, front and back. */
  const legacy = () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
    d.layout = splitCell(d.layout, "c3", "x", [{ mm: 70 }]);
    d.layout = mergeCells(d.layout, ["c1", "c3"], t);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]);
    // A Split seam inside the L's piece (c1 and c4 stay joined across d3): it breaks the rules already.
    d.layout = setSeam(d.layout, "d2", "on");
    expect(layoutOf(d).problems).toEqual([]);
    expect(allRectangular(d.layout, innerRegion(d), t)).toBe(false);
    expect(layoutOf(d).compartments.find((c) => c.id === "c1")!.parts).toBeDefined();
    return d;
  };
  const idOf = (d: Design, a: string, b: string) => layoutOf(d).segments.find((s) => s.cells.includes(a) && s.cells.includes(b))!.dividerId;

  it("doesn't block Merge, Separate, Join and piece drags elsewhere", () => {
    const d = legacy();
    const region = innerRegion(d);
    // d4 parts c2 and c5 on the right; d1 is the column's wall.
    expect(mergeAt(d.layout, region, t, idOf(d, "c2", "c5"))).not.toBeNull();
    const col = idOf(d, "c1", "c2");
    const parted = withLayout(d, separateAt(d.layout, region, t, col));
    expect(joinSeam(parted.layout, region, t, col)).not.toBeNull();
    const ids = planPieces(layoutOf(parted)).find((p) => p.ids.includes("c2"))!.ids;
    const moved = withLayout(parted, movePieceWall(parted.layout, region, t, ids, { axis: "x", high: false }, line(parted, col) + 40));
    const gap = layoutOf(moved).compartments.find((c) => c.empty)!;
    expect(growOptions(moved.layout, region, t, gap.id)).not.toHaveLength(0);
  });

  it("can be edited inside a piece that isn't a rectangle already", () => {
    // Left column: the L (c1 merged with c3) round c4 at the back left, c4 a piece of its own;
    // the right column (c2 over c5) joins the L across d1: one piece, not a rectangle.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 150 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 120 }]);
    d.layout = splitCell(d.layout, "c3", "x", [{ mm: 70 }]);
    // c3 back left, c4 back right: swap so the notch (c4) sits against the drawer.
    d.layout = mergeCells(d.layout, ["c1", "c4"], t);
    d.layout = setSeam(setSeam(d.layout, "d2", "on"), "d3", "on");
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]);
    const region = innerRegion(d);
    const piece = planPieces(layoutOf(d)).find((p) => p.ids.includes("c1"))!;
    expect(piece.rectangular).toBe(false);
    expect(piece.ids).toContain("c2");
    // Merging the right column's two compartments changes the piece's compartments, and adds no rule break.
    const v = layoutOf(d).segments.find((x) => x.cells.includes("c2") && x.cells.includes("c5"))!.dividerId;
    expect(mergeAt(d.layout, region, t, v)).not.toBeNull();
  });

  it("still deletes a divider beside it", () => {
    const d = legacy();
    // d3 stands between c3 (merged into c1) and c4.
    const next = withLayout(d, mergeAt(d.layout, innerRegion(d), t, "d3"));
    expect(layoutOf(next).compartments.some((c) => c.id === "c4")).toBe(false);
  });
});

describe("separate inside a piece the tile plan cuts (#206)", () => {
  // The cutlery tray is one piece printed in tiles A to D: auto seams d1, d3 and d6. Piece D is c4, c5, c6.
  const cutlery = () => loadDesign(TEMPLATES.find((x) => x.name === "Cutlery tray")!.text);
  const on = (d: Design) =>
    layoutOf(d)
      .dividers.filter((v) => v.seamMode === "on")
      .map((v) => v.id)
      .sort();
  const separated = (id: string) => {
    const d = cutlery();
    const seams = tileSeams(generate(d).layout.dividers);
    expect(seams.map((s) => s.id).sort()).toEqual(["d1", "d3", "d6"]);
    return withLayout(d, separateAt(d.layout, innerRegion(d), t, id, undefined, seams));
  };

  it("parts a full-depth divider in a piece of three compartments, only the auto seams it needs made seams", () => {
    const d = cutlery();
    // Alone, a seam on d5 sits inside the one piece the tray is: it isn't a rectangle round it.
    expect(separateAt(d.layout, innerRegion(d), t, "d5")).toBeNull();
    const parted = separated("d5");
    // d1 alone parts the back row from the front; d3 and d6 stay auto.
    expect(on(parted)).toEqual(["d1", "d5"]);
    expect(pieceIds(parted)).toEqual(["c1+c7", "c2+c3+c4+c5", "c6"]);
    expect(allRectangular(parted.layout, innerRegion(parted), t)).toBe(true);
  });

  it("makes an auto seam a seam, pinning only the other one it needs", () => {
    expect(on(separated("d3"))).toEqual(["d1", "d3"]);
    expect(on(separated("d6"))).toEqual(["d1", "d6"]);
  });

  it("leaves no tile cut it didn't need on a bed the tray fits", () => {
    const big = { ...separated("d5"), bed: { w: 2000, d: 2000 } };
    expect(tileSeams(generate({ ...cutlery(), bed: big.bed }).layout.dividers)).toEqual([]);
    const cut = generate(big)
      .layout.dividers.filter((v) => v.seam)
      .map((v) => v.id)
      .sort();
    expect(cut).toEqual(["d1", "d5"]);
  });
});

describe("a tap on an auto seam (#202 review)", () => {
  it("changes nothing until the drag moves", async () => {
    const { dragBase } = await import("../src/app/dragstart.js");
    const d = three();
    const prepare = (l: LayoutNode) => setSeam(l, "d2", "auto");
    expect(dragBase(d.layout, prepare, 0)).toBe(d.layout);
    expect(dragBase(d.layout, prepare, 1.5)).not.toBe(d.layout);
    expect(dragBase(d.layout, undefined, 1.5)).toBe(d.layout);
  });
});

describe("a typed size that doesn't take (#202 review)", () => {
  it("says Blocked by a neighbour only when a neighbour is in the way", async () => {
    const { BLOCKED_TOAST, sizeFail } = await import("../src/app/resize.js");
    expect(sizeFail("neighbour").toast).toBe(BLOCKED_TOAST);
    expect(sizeFail("nan")).toEqual({ text: "Type a size in mm.", toast: null });
    expect(sizeFail("small").toast).toBeNull();
    expect(sizeFail("range", "Between 5 and 90 mm.")).toEqual({ text: "Between 5 and 90 mm.", toast: null });
  });
});

describe("Lock on a seam (#207)", () => {
  // The cutlery example: A.1 | B.1 in front either side of d6, made a seam; behind, C.1 | D.1 either side of d3.
  const cutlery = (): Design => {
    const d = loadDesign(TEMPLATES.find((x) => x.name === "Cutlery tray")!.text);
    return { ...d, layout: setSeam(d.layout, "d6", "on") };
  };
  const seams = (d: Design) => seamDividers(generate(d).layout.dividers);
  const crossings = (d: Design) => lockCrossings(d, true, ["d6"], seams(d));
  /** A divider moved `by` mm, as a drag moves it. */
  const shifted = (d: Design, id: string, by: number): Design => ({ ...d, layout: moveWall(d, id, { mm: layoutOf(d).dividers.find((x) => x.id === id)!.u + by }) });
  /** d6 dragged in line with d3. */
  const aligned = () => {
    const d = cutlery();
    return shifted(d, "d6", line(d, "d3") - line(d, "d6"));
  };
  const locked = () => {
    const d = aligned();
    return { ...d, layout: setLineLock(d.layout, crossings(d), ["d6"], "x", true) };
  };

  it("shows only where the seam lines up with another line on its axis", () => {
    expect(crossings(cutlery())).toEqual([]);
    const d = aligned();
    expect(line(d, "d6")).toBeCloseTo(line(d, "d3"), 9);
    expect(crossings(d).map((c) => [c.divider, c.low, c.high])).toEqual([["d1", "d6", "d3"]]);
    expect(lineLocked(crossings(d), "x")).toBe(false);
  });

  it("connects the lines: dragging either moves both", () => {
    const d = locked();
    expect(lineLocked(crossings(d), "x")).toBe(true);
    expect(seamLocked(d.layout, "d6")).toBe(false);
    for (const [id, other] of [["d6", "d3"], ["d3", "d6"]]) {
      const from = line(d, id);
      const moved = shifted(d, id, 20);
      expect(line(moved, id)).toBeCloseTo(from + 20, 6);
      expect(line(moved, other)).toBeCloseTo(line(moved, id), 6);
    }
  });

  it("broken, frees each line to drag on its own again", () => {
    const l = locked();
    const d = { ...l, layout: setLineLock(l.layout, crossings(l), ["d6"], "x", false) };
    expect(lineLocked(crossings(d), "x")).toBe(false);
    expect(joinedTo(d, "d6")).toEqual([]);
    const at = line(d, "d3");
    const moved = shifted(d, "d6", 20);
    expect(line(moved, "d6")).toBeCloseTo(at + 20, 6);
    expect(line(moved, "d3")).toBeCloseTo(at, 6);
    // Its pieces run on across the auto seam d1: no wall of their own on d6, so the drag moves the whole line, never pinned.
    const piece = planPieces(layoutOf(d)).find((p) => p.ids.includes("c7"))!;
    expect(pieceWallOn(piece.rect, "x", false, line(d, "d6"), d.wall)).toBe(false);
  });

  it("lines up a snapped drag closely enough to make the crossing, rounded for the file", () => {
    const d = cutlery();
    const v = layoutOf(d).dividers.find((x) => x.id === "d6")!;
    const at = draggedPosition({ ratio: 0.5 }, v.u + line(d, "d3") - line(d, "d6"), v.free, true);
    expect("ratio" in at && String(at.ratio).replace(/^0\./, "").length).toBeLessThanOrEqual(12);
    const snapped = { ...d, layout: moveWall(d, "d6", at) };
    expect(crossings(snapped).map((c) => [c.divider, c.low, c.high])).toEqual([["d1", "d6", "d3"]]);
    // In mm: float noise gone.
    expect(draggedPosition({ mm: 10 }, 0.1 + 0.2 + 100, v.free, true)).toEqual({ mm: 100.3 });
    expect(draggedPosition({ mm: 10 }, 100.3, v.free, false)).toEqual({ mm: 100.5 });
  });

  it("offers Break for an older seam lock first, even on a seam lined up with a line", () => {
    expect(seamLockKind(cutlery(), ["d6"], seams(cutlery()))).toBeNull();
    const d = aligned();
    expect(seamLockKind(d, ["d6"], seams(d))).toBe("line");
    const old = { ...d, layout: setSeamLock(d.layout, "d6", true) };
    expect(seamLockKind(old, ["d6"], seams(old))).toBe("seam");
    // Broken, the line's Lock is back.
    const broken = { ...old, layout: setSeamLock(old.layout, "d6", false) };
    expect(seamLockKind(broken, ["d6"], seams(broken))).toBe("line");
  });

  it("knows a piece's own wall on a seam", () => {
    const d = three();
    const red = planPieces(layoutOf(d)).find((p) => p.ids.includes("c1"))!;
    expect(pieceWallOn(red.rect, "x", true, line(d, "d1"), t)).toBe(true);
    expect(pieceWallOn(red.rect, "x", false, line(d, "d1"), t)).toBe(false);
  });
});
