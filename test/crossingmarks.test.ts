import { describe, expect, it } from "vitest";
import { crossingsOf, moveDivider, newDesign, setSeam, setCrossingState, splitCell, type Design } from "../src/core/index.js";
import { innerRegion, layoutOf } from "../src/core/design.js";
import { crossingKey, cycleAt, joinedTo, moveWall, partKeys, partLength, planCrossings, pressedPart, seamDividers, selectedPart } from "../src/app/crossingmarks.js";
import { moveRun } from "../src/app/segmove.js";
import { CROSSING_MM, crossingLabel } from "../src/app/plan.js";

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
