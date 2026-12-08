import { describe, expect, it } from "vitest";
import { crossingsOf, dividerRange, joinedWallRange, moveDivider, newDesign, setSeam, setCrossingState, splitCell, wallParts, type Design } from "../src/core/index.js";
import { innerRegion, layoutOf } from "../src/core/design.js";
import { crossingKey, cycleAt, joinedTo, movePart, moveWall, partKeys, partLength, partMove, planCrossings, pressedPart, seamDividers, selectedPart } from "../src/app/crossingmarks.js";
import { moveRun } from "../src/app/segmove.js";
import { CROSSING_MM, crossingAt, crossingLabel } from "../src/app/plan.js";

// Drawer 200×150: inner region x 1.6..196.4, y 1.6..145.4, walls 1.6.
const base = (): Design => newDesign("t", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });

/** Two columns (d1), each cut front/back at 60 mm: d2 on the left, d3 on the right, in line. */
function grid(): Design {
  const d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
  return d;
}

const none = new Set<string>();
const r = (v: number) => Math.round(v * 1e6) / 1e6;
const rooms = (d: Design) =>
  Object.fromEntries(
    layoutOf(d)
      .compartments.map((c) => [c.id, [c.x, c.y, c.w, c.d].map(r)] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
/** The one crossing's mark. */
const mark = (d: Design, seams = none) => {
  const all = planCrossings(d, seams);
  expect(all).toHaveLength(1);
  return all[0];
};
/** Click the one mark: the design after. */
const click = (d: Design, seams = none): Design => {
  const next = cycleAt(d, seams, mark(d, seams).key);
  expect(next).toBeDefined();
  return { ...d, layout: next!.layout };
};
/** A divider's centreline, mm. */
const line = (d: Design, id: string) => {
  const v = layoutOf(d).dividers.find((x) => x.id === id)!;
  return r(v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2);
};

/** d5 meets d1 in line with d2, but no tree has d2+d5 as one wall: — is a crossing cut on d1. */
function cutWall(): Design {
  let d = base();
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
  d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d5
  const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
  while (planCrossings(d, none).find((m) => m.key === key)!.state !== "y") d = { ...d, layout: cycleAt(d, none, key)!.layout };
  return d;
}

describe("crossing marks (#181)", () => {
  it("marks each crossing at its centre with the wall running through", () => {
    const m = mark(grid());
    expect(m).toMatchObject({ key: "d1:d2:d3", state: "x", seam: false });
    expect(r(m.x)).toBe(r(1.6 + 100 + 0.8));
    expect(r(m.y)).toBe(r(1.6 + 60 + 0.8));
  });

  it("draws a 9 mm square with a bar along the wall running through", () => {
    expect(CROSSING_MM.square).toBe(9);
    expect(CROSSING_MM.bar).toBeGreaterThan(CROSSING_MM.square);
  });

  it("says which wall runs through", () => {
    expect(crossingLabel({ state: "x", seam: false })).toBe("Front-to-back wall runs through · click to change");
    expect(crossingLabel({ state: "y", seam: false })).toBe("Left-to-right wall runs through · click to change");
    expect(crossingLabel({ state: "both", seam: false })).toBe("Both walls run through · click to change");
    expect(crossingLabel({ state: "x", seam: true })).toBe("Tile seam runs through · click to change");
    expect(crossingLabel({ state: "both", seam: true })).toBe("Joined across the tile seam · click to change");
  });

  it("a click cycles — → | → +, and no wall moves", () => {
    let d = grid();
    d = { ...d, layout: setCrossingState(d.layout, innerRegion(d), d.wall, crossingsOf(d.layout, layoutOf(d))[0], "y")! };
    const was = rooms(d);
    const seen = [mark(d).state];
    for (let i = 0; i < 3; i++) {
      d = click(d);
      expect(rooms(d)).toEqual(was);
      seen.push(mark(d).state);
    }
    expect(seen).toEqual(["y", "x", "both", "y"]);
  });

  it("across a tile seam, a click only joins and parts: two states", () => {
    let d = grid();
    d.layout = setSeam(d.layout, "d1", "on");
    const seams = seamDividers(layoutOf(d).dividers.map((v) => ({ id: v.id, seam: v.seamMode === "on" })));
    const seen = [mark(d, seams).state];
    for (let i = 0; i < 2; i++) {
      d = click(d, seams);
      seen.push(mark(d, seams).state);
    }
    expect(seen).toEqual(["x", "both", "x"]);
    expect(mark(d, seams).seam).toBe(true);
  });

  it("no mark unless the walls are in line", () => {
    const d = grid();
    d.layout = moveDivider(d.layout, "d3", { mm: 70 });
    expect(planCrossings(d, none)).toEqual([]);
  });

  it("a crossing a drag makes: the wall that stood still runs through", () => {
    const d = grid();
    d.layout = moveDivider(d.layout, "d3", { mm: 70 });
    // d3 dragged back in line with d2: d1 stood still and runs through.
    d.layout = moveDivider(d.layout, "d3", { mm: 60 });
    expect(mark(d).state).toBe("x");
  });

  it("keeps its state when walls move apart and back, and when the wall through it is dragged", () => {
    let d = click(grid()); // | → +
    expect(mark(d).state).toBe("both");
    d = { ...d, layout: moveDivider(d.layout, "d3", { mm: 70 }) };
    expect(planCrossings(d, none)).toEqual([]);
    d = { ...d, layout: moveDivider(d.layout, "d3", { mm: 60 }) };
    expect(mark(d).state).toBe("both");
    // Drag d1, the wall the pair meets: the state moves with the crossing.
    d = { ...d, layout: moveDivider(d.layout, "d1", { mm: 80 }) };
    const m = mark(d);
    expect(m.state).toBe("both");
    expect(r(m.x)).toBe(r(1.6 + 80 + 0.8));
  });

  it("joined (+), the pair is one wall: selected and moved together", () => {
    const d = click(grid());
    expect(joinedTo(d, "d2")).toEqual(["d3"]);
    const moved = { ...d, layout: moveWall(d, "d2", { mm: 70 }) };
    expect(line(moved, "d2")).toBe(r(1.6 + 70 + 0.8));
    expect(line(moved, "d3")).toBe(r(1.6 + 70 + 0.8));
    expect(mark(moved).state).toBe("both");
    // Not joined: d2 moves alone.
    const g = grid();
    expect(joinedTo(g, "d2")).toEqual([]);
    const alone = { ...g, layout: moveWall(g, "d2", { mm: 70 }) };
    expect(line(alone, "d3")).toBe(r(1.6 + 60 + 0.8));
  });

  it("flipped (—), the pair is one divider and the old one two", () => {
    let d = click(click(grid())); // | → + → —
    expect(mark(d).state).toBe("y");
    // One divider runs left to right through the crossing: moving it moves all of it.
    const through = layoutOf(d).dividers.filter((v) => v.axis === "y");
    expect(through).toHaveLength(1);
    d = { ...d, layout: moveWall(d, through[0].id, { mm: 50 }) };
    expect(layoutOf(d).problems).toEqual([]);
    expect(mark(d).state).toBe("y");
  });

  it("a wall cut at a crossing: a press moves only the part it lands on", () => {
    // d5 meets d1 in line with d2, but no tree has d2+d5 as one wall: — is a crossing cut.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d5
    const c = planCrossings(d, none).find((m) => m.key === crossingKey({ divider: "d1", low: "d2", high: "d5" }))!;
    expect(pressedPart(d, "d1", 20)).toBeUndefined();
    let x = d;
    while (planCrossings(x, none).find((m) => m.key === c.key)!.state !== "y") x = { ...x, layout: cycleAt(x, none, c.key)!.layout };
    expect(pressedPart(x, "d1", 20)?.map((s) => s.cells.join("|"))).toEqual(["c1|c2"]);
    expect(pressedPart(x, "d1", 120)?.map((s) => s.cells.join("|"))).toEqual(["c3|c6", "c3|c4"]);
    // The pair runs through: one wall.
    expect(joinedTo(x, "d2")).toEqual(["d5"]);
  });

  it("a part of a wall cut at a crossing is a wall of its own: selected, sized and moved alone", () => {
    const x = cutWall();
    const back = pressedPart(x, "d1", 120)!;
    const keys = partKeys(back);
    expect(keys).toEqual(["c3|c6", "c3|c4"]);
    // Its length: from the crossing to the back wall, not all of d1.
    const v = layoutOf(x).dividers.find((d) => d.id === "d1")!;
    expect(r(partLength(back))).toBeLessThan(r(v.d));
    expect(r(partLength(back) + partLength(pressedPart(x, "d1", 20)!))).toBeLessThanOrEqual(r(v.d));
    // Still named by its keys once moved: it moves alone, the front part stays.
    const moved = { ...x, layout: moveRun(x.layout, back, 10) };
    const again = selectedPart(moved, "d1", keys)!;
    expect(partKeys(again)).toEqual(keys);
    expect(again.every((s) => r(s.offset) === 10)).toBe(true);
    expect(selectedPart(moved, "d1", ["c1|c2"])!.every((s) => s.offset === 0)).toBe(true);
    // Whole again once the crossing isn't cut.
    let y = x;
    const key = crossingKey({ divider: "d1", low: "d2", high: "d5" });
    y = { ...y, layout: cycleAt(y, none, key)!.layout }; // — → |
    expect(selectedPart(y, "d1", keys)).toBeUndefined();
  });
});

/** The compartment holding a point (mm, tile coordinates). */
const cellAt = (d: Design, x: number, y: number) => layoutOf(d).compartments.find((c) => x > c.x && x < c.x + c.w && y > c.y && y < c.y + c.d)!.id;
/** The divider whose box holds a point. */
const dividerAt = (d: Design, x: number, y: number) => layoutOf(d).dividers.find((v) => x >= v.x - 1e-6 && x <= v.x + v.w + 1e-6 && y >= v.y - 1e-6 && y <= v.y + v.d + 1e-6)!.id;

/**
 * A front-to-back wall at x = 101.6 in two dividers either side of a left-to-right one at
 * y ≈ 91.6, joined there (+); the front one is also cut by a crossing at y ≈ 41.6 that can't
 * regroup (— as a cut). Its back part runs into the + crossing.
 */
function cutAndJoined(): { d: Design; front: string; back: string } {
  let d = base();
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 90 }]);
  d.layout = splitCell(d.layout, cellAt(d, 50, 20), "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, cellAt(d, 50, 120), "x", [{ mm: 100 }]);
  // Left of the front wall a left-to-right wall at 40; right of it, nested so no tree has the two as one wall.
  d.layout = splitCell(d.layout, cellAt(d, 50, 20), "y", [{ mm: 40 }]);
  d.layout = splitCell(d.layout, cellAt(d, 150, 20), "y", [{ mm: 70 }]);
  d.layout = splitCell(d.layout, cellAt(d, 150, 20), "x", [{ mm: 40 }]);
  d.layout = splitCell(d.layout, cellAt(d, 120, 20), "y", [{ mm: 40 }]);
  const front = dividerAt(d, 102.4, 20);
  const back = dividerAt(d, 102.4, 120);
  // Joined (+) by a link: no flip, the tree stays as built.
  const plus = crossingsOf(d.layout, layoutOf(d)).find((c) => c.low === front && c.high === back)!;
  d = { ...d, layout: setCrossingState(d.layout, innerRegion(d), d.wall, plus, "both")! };
  const cut = planCrossings(d, none).find((m) => m.key.startsWith(`${front}:`))!;
  while (planCrossings(d, none).find((m) => m.key === cut.key)!.state !== "y") d = { ...d, layout: cycleAt(d, none, cut.key)!.layout };
  return { d, front, back };
}

describe("crossing review fixes (#181)", () => {
  it("a redrawn mark is found again where it was, even renamed by a flip", () => {
    let d = click(grid()); // | → +
    const was = mark(d);
    d = click(d); // + → —: a flip regroups and renames
    const now = crossingAt(planCrossings(d, none), was.x, was.y);
    expect(now?.state).toBe("y");
    expect(now?.key).not.toBe(was.key);
    expect(crossingAt(planCrossings(d, none), was.x + 1, was.y)).toBeUndefined();
  });

  it("a joined wall's range is inside every member's, narrower than one divider's", () => {
    // As grid(), but the right column has a second wall 20 mm behind d3, in the same split.
    let d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }, { mm: 80 }]);
    d = click(d); // | → +: d2 and d3 one wall
    expect(joinedTo(d, "d2")).toEqual(["d3"]);
    const lay = layoutOf(d);
    const alone = dividerRange(d.layout, lay.dividers, "d2")!;
    const joined = joinedWallRange(d.layout, lay, "d2")!;
    expect(joined.max).toBeLessThan(alone.max);
    // Moving the joined wall to its own range's edge fails; inside the joined range it builds.
    expect(layoutOf({ ...d, layout: moveWall(d, "d2", { mm: alone.max - 0.5 }) }).problems).not.toEqual([]);
    expect(layoutOf({ ...d, layout: moveWall(d, "d2", { mm: joined.max - 0.5 }) }).problems).toEqual([]);
  });

  it("a part joined (+) across another crossing moves with its partner: the wall running through moves as one", () => {
    const { d, front, back } = cutAndJoined();
    const lay = layoutOf(d);
    const parts = wallParts(d.layout, lay, front);
    expect(parts.length).toBe(2);
    const backPart = pressedPart(d, front, 70)!;
    const m = partMove(d, front, backPart);
    expect(m.dividers).toEqual([back]);
    expect(m.shifted).toEqual([front]);
    const moved = { ...d, layout: movePart(d, m, 5) };
    expect(layoutOf(moved).problems).toEqual([]);
    // The back divider's line moved with the part; the front part stayed.
    expect(line(moved, back)).toBe(r(line(d, back) + 5));
    const seg = (x: Design, keys: string[]) => layoutOf(x).segments.filter((s) => s.dividerId === front && keys.includes(s.cells.join("|")));
    /** Where segments stand across the wall: their centrelines. */
    const at = (x: Design, keys: string[]) => [...new Set(seg(x, keys).map((s) => r(s.rect.x + s.rect.w / 2)))];
    expect(at(moved, partKeys(backPart))).toEqual([r(line(d, front) + 5)]);
    const frontPart = pressedPart(d, front, 20)!;
    expect(at(moved, partKeys(frontPart))).toEqual([line(d, front)]);
    // Still in line: the + crossing is kept.
    expect(planCrossings(moved, none).some((c) => c.key.endsWith(`:${front}:${back}`) && c.state === "both")).toBe(true);
    // The front part is not at that crossing: nothing joins it.
    expect(partMove(d, front, frontPart)).toEqual({ segments: frontPart, dividers: [], shifted: [], held: [], joinedParts: [] });
  });
});

