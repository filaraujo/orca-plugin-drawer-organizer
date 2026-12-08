import { describe, expect, it } from "vitest";
import {
  breakCrossing,
  crossingStates,
  crossingsOf,
  cycleCrossing,
  flipCrossing,
  joinCrossing,
  joinedWall,
  joinedWallRange,
  loadDesign,
  moveDivider,
  moveJoinedWall,
  newDesign,
  removeDivider,
  serializeDesign,
  setCrossingState,
  setSeam,
  setSegmentOffset,
  setDividerHeight,
  setNotch,
  tileSeamDividers,
  wallParts,
  splitCell,
  validateDesign,
  equalParts,
  type Crossing,
  type Design,
  type LayoutNode,
} from "../src/core/index.js";
import { computeLayout } from "../src/core/layout.js";
import { innerRegion, layoutOf } from "../src/core/design.js";
import { readFileSync } from "node:fs";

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

const crossings = (d: Design) => crossingsOf(d.layout, layoutOf(d));
const only = (d: Design): Crossing => {
  const all = crossings(d);
  expect(all).toHaveLength(1);
  return all[0];
};
const r = (v: number) => Math.round(v * 1e6) / 1e6;
/** Compartments as built, by id: what must not change when a crossing flips. */
const rooms = (d: Design) =>
  Object.fromEntries(
    layoutOf(d)
      .compartments.map((c) => [c.id, [c.x, c.y, c.w, c.d].map(r)] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
const set = (d: Design, layout: LayoutNode | undefined): Design => {
  expect(layout).toBeDefined();
  return { ...d, layout: layout! };
};
const flip = (d: Design, c: Crossing) => set(d, flipCrossing(d.layout, innerRegion(d), d.wall, c));

describe("crossings: finding them", () => {
  it("finds walls meeting a divider in line from both sides, front-to-back running through", () => {
    const c = only(grid());
    expect(c).toMatchObject({ divider: "d1", axis: "x", low: "d2", high: "d3", state: "x", seam: false });
    expect(r(c.x)).toBe(r(1.6 + 100 + 0.8));
    expect(r(c.y)).toBe(r(1.6 + 60 + 0.8));
  });

  it("finds none when the walls are not in line", () => {
    const d = grid();
    d.layout = moveDivider(d.layout, "d3", { mm: 70 });
    expect(crossings(d)).toEqual([]);
  });

  it("a crossing a new split makes keeps the wall that stood still running through", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 40 }]);
    expect(crossings(d)).toEqual([]);
    // Dragging d3 into line with d2: d1 stood still and runs through.
    d.layout = moveDivider(d.layout, "d3", { mm: 60 });
    expect(only(d).state).toBe("x");
  });
});

describe("crossings: join and break", () => {
  it("join stores a link on the through divider and moves no wall", () => {
    const d = grid();
    const before = rooms(d);
    const joined = set(d, joinCrossing(d.layout, only(d)));
    expect(only(joined).state).toBe("both");
    expect(rooms(joined)).toEqual(before);
    const json = JSON.parse(serializeDesign(joined));
    expect(json.layout.dividers[0].links).toEqual([["d2", "d3"]]);
  });

  it("break drops the link and leaves no empty field", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const broken = set(joined, breakCrossing(joined.layout, only(joined)));
    expect(only(broken).state).toBe("x");
    expect(broken.layout).toEqual(d.layout);
  });

  it("joined walls move as one; the through wall alone does not", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const lay = layoutOf(joined);
    expect(joinedWall(joined.layout, lay, "d2")).toEqual(["d2", "d3"]);
    expect(joinedWall(d.layout, layoutOf(d), "d2")).toEqual(["d2"]);
    const moved = set(joined, moveJoinedWall(joined.layout, lay, "d2", { mm: 80 }));
    const c = only(moved);
    expect(c.state).toBe("both");
    expect(r(c.y)).toBe(r(1.6 + 80 + 0.8));
  });

  it("a joined wall's range is inside every member's", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }, { mm: 100 }]);
    const c = only(d);
    expect([c.low, c.high]).toEqual(["d2", "d3"]);
    const joined = set(d, joinCrossing(d.layout, c));
    // d2 alone reaches the back wall (free 142.2); d3 stops at d4 (100).
    expect(joinedWallRange(joined.layout, layoutOf(joined), "d2")).toEqual({ min: 0, max: 100 });
    expect(joinedWallRange(d.layout, layoutOf(d), "d2")!.max).toBeCloseTo(142.2);
  });

  it("keeps the link while a wall it sits on is dragged", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const dragged = { ...joined, layout: moveDivider(joined.layout, "d1", { mm: 120 }) };
    const c = only(dragged);
    expect(c.state).toBe("both");
    expect(r(c.x)).toBe(r(1.6 + 120 + 0.8));
  });

  it("keeps the link while the walls move apart, and joins again when they are back in line", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const apart = { ...joined, layout: moveDivider(joined.layout, "d3", { mm: 75 }) };
    expect(crossings(apart)).toEqual([]);
    expect(joinedWall(apart.layout, layoutOf(apart), "d2")).toEqual(["d2"]);
    const back = { ...apart, layout: moveDivider(apart.layout, "d3", { mm: 60 }) };
    expect(only(back).state).toBe("both");
  });

  it("removing a joined divider drops its link", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const removed = removeDivider(joined.layout, "d3");
    const json = JSON.stringify(removed);
    expect(json).not.toContain("links");
  });
});

describe("crossings: flipping the parent", () => {
  it("flips to left-to-right running through without moving a wall", () => {
    const d = grid();
    const before = rooms(d);
    const flipped = flip(d, only(d));
    expect(rooms(flipped)).toEqual(before);
    const c = only(flipped);
    // d2 and d3 are now one divider d2; d1 is cut in two, its back part new.
    expect(c).toMatchObject({ divider: "d2", axis: "y", low: "d1", high: "d4", state: "y" });
    expect(flipped.layout).toMatchObject({ kind: "split", axis: "y", dividers: [{ id: "d2", at: { mm: 60 } }] });
    expect(() => validateDesign(flipped)).not.toThrow();
  });

  it("flips back: front-to-back runs through again", () => {
    const d = grid();
    const flipped = flip(d, only(d));
    const back = flip(flipped, only(flipped));
    expect(rooms(back)).toEqual(rooms(d));
    expect(only(back)).toMatchObject({ divider: "d1", axis: "x", state: "x" });
    expect(back.layout).toMatchObject({ kind: "split", axis: "x", dividers: [{ id: "d1", at: { mm: 100 } }] });
  });

  it("cycles left to right → front to back → both → left to right", () => {
    let d = grid();
    const seen: string[] = [];
    // Start at — (one flip), then cycle three times.
    d = flip(d, only(d));
    for (let i = 0; i < 3; i++) {
      seen.push(only(d).state);
      const next = cycleCrossing(d.layout, innerRegion(d), d.wall, only(d));
      d = { ...d, layout: next.layout };
      expect(only(d).state).toBe(next.state);
      expect(rooms(d)).toEqual(rooms(grid()));
    }
    seen.push(only(d).state);
    expect(seen).toEqual(["y", "x", "both", "y"]);
  });

  it("sets any state straight from both", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const c = only(joined);
    const lr = set(joined, setCrossingState(joined.layout, innerRegion(d), d.wall, c, "y"));
    expect(only(lr).state).toBe("y");
    expect(JSON.stringify(lr.layout)).not.toContain("links");
    expect(setCrossingState(joined.layout, innerRegion(d), d.wall, c, "both")).toBe(joined.layout);
  });

  it("keeps equal parts and settings when it regroups three columns", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", equalParts(3));
    for (const id of ["c1", "c2", "c3"]) d.layout = splitCell(d.layout, id, "y", [{ ratio: 0.5 }]);
    d.layout = moveDivider(d.layout, "d1", { ratio: 1 / 3 });
    const before = rooms(d);
    const all = crossings(d);
    expect(all.map((c) => [c.divider, c.low, c.high])).toEqual([
      ["d1", "d3", "d4"],
      ["d2", "d4", "d5"],
    ]);
    // The pair's seam setting stays on the merged wall.
    for (const id of ["d3", "d4", "d5"]) d.layout = setSeam(d.layout, id, "off");
    const flipped = flip(d, all[0]);
    expect(rooms(flipped)).toEqual(before);
    // The other crossing is still there, still front-to-back.
    const now = crossings(flipped);
    expect(now.map((c) => [c.divider, c.state])).toEqual(expect.arrayContaining([["d2", "x"], ["d3", "y"]]));
    // Flip the second one too: one left-to-right wall across all three columns.
    const twice = flip(flipped, now.find((c) => c.divider === "d2")!);
    expect(rooms(twice)).toEqual(before);
    expect(JSON.stringify(twice.layout)).toContain('"id":"d3","at":{"ratio":0.5},"seam":"off"');
    expect(twice.layout).toMatchObject({ kind: "split", axis: "y", dividers: [{ id: "d3" }] });
    expect(crossings(twice).every((c) => c.divider === "d3" && c.state === "y")).toBe(true);
    // And back, one at a time.
    let back = twice;
    for (const c of crossings(twice)) back = flip(back, crossings(back).find((x) => x.low === c.low)!);
    expect(rooms(back)).toEqual(before);
    expect(crossings(back).every((c) => c.axis === "x")).toBe(true);
  });

  it("keeps moved segments on the divider they belong to", () => {
    const d = grid();
    // The left back compartment cut left/right (d4): d2's left stretch c1|c3 can move.
    d.layout = splitCell(d.layout, "c3", "x", [{ mm: 40 }]);
    d.layout = setSegmentOffset(d.layout, "d2", ["c1", "c3"], 10);
    expect(layoutOf(d).problems).toEqual([]);
    const notched = (x: Design) => layoutOf(x).compartments.filter((c) => c.parts).map((c) => c.id);
    expect(notched(d)).toEqual(["c1"]);
    const flipped = flip(d, crossings(d).find((c) => c.divider === "d1")!);
    expect(layoutOf(flipped).problems).toEqual([]);
    expect(notched(flipped)).toEqual(["c1"]);
    expect(rooms(flipped)).toEqual(rooms(d));
    const back = flip(flipped, crossings(flipped).find((c) => c.divider === "d2")!);
    expect(rooms(back)).toEqual(rooms(d));
    expect(notched(back)).toEqual(["c1"]);
  });

  it("a moved segment beside the crossing: no flip, the — state is a crossing cut", () => {
    const d = grid();
    d.layout = setSegmentOffset(d.layout, "d1", ["c3", "c4"], 10);
    expect(layoutOf(d).problems).toEqual([]);
    const c = only(d);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    expect(crossingStates(c)).toEqual(["y", "x", "both"]);
    const cutAt = set(d, setCrossingState(d.layout, innerRegion(d), d.wall, c, "y"));
    expect(rooms(cutAt)).toEqual(rooms(d));
    expect(only(cutAt).state).toBe("y");
    expect(cutAt.layout).toMatchObject({ dividers: [{ id: "d1", cuts: [["d2", "d3"]] }] });
    // The pair runs through: it moves as one.
    expect(joinedWall(cutAt.layout, layoutOf(cutAt), "d2")).toEqual(["d2", "d3"]);
  });

  it("refuses a flip when the pair's heights differ", () => {
    const d = grid();
    d.layout = setDividerHeight(d.layout, "d3", 30);
    const c = only(d);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    const cutAt = set(d, setCrossingState(d.layout, innerRegion(d), d.wall, c, "y"));
    expect(only(cutAt).state).toBe("y");
  });

  it("keeps the through wall's notch over a flip and back, and the pair's", () => {
    const d = grid();
    d.layout = setNotch(d.layout, "d1", {});
    d.layout = setNotch(d.layout, "d3", { width: 20 });
    const flipped = flip(d, only(d));
    // d1's middle is behind the crossing: the notch goes with its back part, d4.
    const divs = (x: Design) => Object.fromEntries(layoutOf(x).dividers.map((v) => [v.id, v.notch]));
    expect(divs(flipped)).toEqual({ d2: { width: 20 }, d1: undefined, d4: {} });
    const back = flip(flipped, only(flipped));
    // Back: d2's middle is left of the crossing, so its notch stays on d2; d1 gets its own back.
    expect(divs(back)).toEqual({ d1: {}, d2: { width: 20 }, d5: undefined });
  });

  it("a link on the wall at the cut divider's far end moves to its high part, even while apart", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d2, front
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 50 }]); // d3
    d.layout = splitCell(d.layout, "c3", "y", [{ mm: 50 }]); // d4
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 100 }]); // d5, back
    const top = crossings(d).find((c) => c.divider === "d1")!;
    expect([top.low, top.high]).toEqual(["d2", "d5"]);
    d.layout = joinCrossing(d.layout, top);
    d.layout = moveDivider(d.layout, "d5", { mm: 120 });
    expect(crossings(d).some((c) => c.divider === "d1")).toBe(false);
    const flipped = flip(d, crossings(d).find((c) => c.divider === "d2")!);
    expect(JSON.stringify(flipped.layout)).toContain('"links":[["d6","d5"]]');
    const back = { ...flipped, layout: moveDivider(flipped.layout, "d5", { mm: 100 }) };
    expect(crossings(back).find((c) => c.divider === "d1")).toMatchObject({ low: "d6", high: "d5", state: "both" });
  });

  it("a Split tile seam only joins across: no flip, no cut", () => {
    const d = grid();
    d.layout = setSeam(d.layout, "d1", "on");
    const c = only(d);
    expect(c.seam).toBe(true);
    expect(crossingStates(c)).toEqual(["x", "both"]);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    expect(setCrossingState(d.layout, innerRegion(d), d.wall, c, "y")).toBeUndefined();
    const next = cycleCrossing(d.layout, innerRegion(d), d.wall, c);
    expect(next.state).toBe("both");
    expect(cycleCrossing(next.layout, innerRegion(d), d.wall, only({ ...d, layout: next.layout })).state).toBe("x");
  });

  it("a divider the tile plan cuts along is a seam too", () => {
    const d = grid();
    d.bed = { w: 120, d: 180 }; // the 194.8 mm wide tray needs a cut: along d1
    const seams = tileSeamDividers(d);
    expect([...seams]).toEqual(["d1"]);
    const c = crossingsOf(d.layout, layoutOf(d), seams)[0];
    expect(c.seam).toBe(true);
    expect(crossingStates(c)).toEqual(["x", "both"]);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c, seams)).toBeUndefined();
    expect(setCrossingState(d.layout, innerRegion(d), d.wall, c, "y", seams)).toBeUndefined();
  });

  it("offers all three states on a plain crossing", () => {
    expect(crossingStates(only(grid()))).toEqual(["y", "x", "both"]);
  });

  it("where the tree can't regroup, — is a crossing cut and the parts move on their own", () => {
    // Right column cut front/back at 100 first, its front part then left/right and that
    // left part front/back: d5 meets d1 in line with d2, but no tree has d2+d5 as one wall.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]); // d1
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]); // d2
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]); // d3
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]); // d4
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]); // d5
    const c = crossings(d).find((x) => x.divider === "d1")!;
    expect([c.low, c.high]).toEqual(["d2", "d5"]);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    expect(crossingStates(c)).toEqual(["y", "x", "both"]);
    // The full cycle, starting from —.
    let x = set(d, setCrossingState(d.layout, innerRegion(d), d.wall, c, "y"));
    expect(rooms(x)).toEqual(rooms(d));
    const seen: string[] = [];
    for (let i = 0; i < 3; i++) {
      const now = crossings(x).find((y) => y.divider === "d1")!;
      seen.push(now.state);
      x = { ...x, layout: cycleCrossing(x.layout, innerRegion(d), d.wall, now).layout };
    }
    seen.push(crossings(x).find((y) => y.divider === "d1")!.state);
    expect(seen).toEqual(["y", "x", "both", "y"]);
    // Cut: d1 is two parts, front and back of the crossing.
    const lay = layoutOf(x);
    const parts = wallParts(x.layout, lay, "d1");
    expect(parts.map((p) => p.map((s) => s.cells.join("|")))).toEqual([["c1|c2"], ["c3|c6", "c3|c4"]]);
    expect(wallParts(d.layout, layoutOf(d), "d1")).toHaveLength(1);
    // Move the back part 10 mm right on its own: no problem, the front part stays.
    const moved = { ...x, layout: parts[1].reduce((l, s) => setSegmentOffset(l, "d1", s.cells, 10), x.layout) };
    const after = layoutOf(moved);
    expect(after.problems).toEqual([]);
    expect(r(after.compartments.find((k) => k.id === "c1")!.w)).toBe(100);
    expect(r(after.compartments.find((k) => k.id === "c3")!.w)).toBe(110);
    // The pair still runs through as one wall.
    expect(joinedWall(moved.layout, after, "d2")).toEqual(["d2", "d5"]);
    expect(crossings(moved).find((y) => y.divider === "d1")!.state).toBe("y");
  });
});

describe("crossings: saving and loading", () => {
  it("links and flipped trees survive save and load", () => {
    const d = grid();
    const joined = set(d, joinCrossing(d.layout, only(d)));
    const loaded = loadDesign(serializeDesign(joined));
    expect(loaded).toEqual(joined);
    expect(only(loaded).state).toBe("both");
    const flipped = flip(d, only(d));
    expect(only(loadDesign(serializeDesign(flipped))).state).toBe("y");
  });

  it("old designs load unchanged, with no links", () => {
    for (const name of ["cutlery-tray", "spice-rows", "bits-and-drivers", "desk-stationery", "junk-drawer"]) {
      const text = readFileSync(new URL(`../src/templates/${name}.json`, import.meta.url), "utf8");
      const d = loadDesign(text);
      expect(JSON.stringify(d.layout)).not.toContain("links");
      expect(crossings(d).every((c) => c.state === c.axis)).toBe(true);
    }
  });

  it("reports malformed links", () => {
    const d = grid();
    const bad = JSON.parse(serializeDesign(d));
    bad.layout.dividers[0].links = [["d2", "d2"]];
    expect(() => validateDesign(bad)).toThrow(/links: each needs two different divider ids/);
    bad.layout.dividers[0].links = [["d2", "d3"], ["d2", "d3"]];
    expect(() => validateDesign(bad)).toThrow(/listed twice/);
    bad.layout.dividers[0].links = [["d2", "d3"], ["d3", "d2"]];
    expect(() => validateDesign(bad)).toThrow(/listed twice/);
    bad.layout.dividers[0].links = [["d2", "d9"]];
    expect(() => validateDesign(bad)).toThrow(/names divider d9 at a crossing, which isn't in the layout/);
    bad.layout.dividers[0].links = "x";
    expect(() => validateDesign(bad)).toThrow(/links must be a list/);
  });
});

describe("crossings: random layouts", () => {
  it("a flip never moves a compartment and flips back", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let flips = 0;
    for (let n = 0; n < 150; n++) {
      const d = base();
      for (let k = 0; k < 6; k++) {
        const lay = layoutOf(d);
        const c = lay.compartments[Math.floor(rand() * lay.compartments.length)];
        const axis = rand() < 0.5 ? "x" : "y";
        const len = axis === "x" ? c.w : c.d;
        // On a 20 mm grid from the region's edge, so walls often line up.
        const start = (axis === "x" ? c.x : c.y) - 1.6;
        const at = Math.ceil((start + 10) / 20) * 20 - start;
        if (at < 6 || at > len - 8) continue;
        d.layout = splitCell(d.layout, c.id, axis, [{ mm: at }]);
      }
      expect(layoutOf(d).problems).toEqual([]);
      for (const c of crossings(d)) {
        // — works at every crossing: by a flip or by a cut, and moves nothing.
        const dash = setCrossingState(d.layout, innerRegion(d), d.wall, c, c.axis === "x" ? "y" : "x");
        expect(dash).toBeDefined();
        const dashed = { ...d, layout: dash! };
        expect(rooms(dashed)).toEqual(rooms(d));
        expect(crossings(dashed).find((x) => x.x === c.x && x.y === c.y)!.state).toBe(c.axis === "x" ? "y" : "x");
        const out = flipCrossing(d.layout, innerRegion(d), d.wall, c);
        if (!out) continue;
        flips++;
        const f = { ...d, layout: out };
        expect(rooms(f)).toEqual(rooms(d));
        expect(() => validateDesign(f)).not.toThrow();
        const mine = crossings(f).find((x) => x.x === c.x && x.y === c.y)!;
        expect(mine.state).toBe(c.axis === "x" ? "y" : "x");
        const back = flipCrossing(f.layout, innerRegion(d), d.wall, mine);
        expect(back).toBeDefined();
        expect(rooms({ ...d, layout: back! })).toEqual(rooms(d));
      }
    }
    expect(flips).toBeGreaterThan(50);
  });
});

describe("crossings: a flip keeps positions meaning what they meant", () => {
  it("equal columns stay equal on a drawer resize after a flip", () => {
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", equalParts(3));
    for (const id of ["c1", "c2", "c3"]) d.layout = splitCell(d.layout, id, "y", [{ ratio: 0.5 }]);
    const flipped = flip(d, crossings(d).find((c) => c.divider === "d1")!);
    expect(JSON.stringify(flipped.layout)).toContain("plusMm");
    for (const size of [{ w: 240, d: 150 }, { w: 170, d: 190 }]) {
      const resize = (x: Design): Design => ({ ...x, drawer: { ...x.drawer, ...size } });
      expect(rooms(resize(flipped))).toEqual(rooms(resize(d)));
    }
  });

  it("joining a pair named the other way round adds no duplicate", () => {
    const d = grid();
    const c = only(d);
    const once = joinCrossing(d.layout, c);
    const twice = joinCrossing(once, { divider: c.divider, low: c.high, high: c.low });
    expect(twice).toMatchObject({ dividers: [{ links: [["d3", "d2"]] }] });
    expect(() => validateDesign({ ...d, layout: twice })).not.toThrow();
  });
});
