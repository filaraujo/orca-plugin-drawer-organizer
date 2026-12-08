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
    // Settings on the merged pair stay with the low one.
    d.layout = setSeam(d.layout, "d3", "off");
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

  it("refuses a flip that would leave a moved segment at a wall's end", () => {
    const d = grid();
    d.layout = setSegmentOffset(d.layout, "d1", ["c3", "c4"], 10);
    expect(layoutOf(d).problems).toEqual([]);
    const c = only(d);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    expect(crossingStates(d.layout, innerRegion(d), d.wall, c)).toEqual(["x", "both"]);
  });

  it("a Split tile seam only joins across: no flip", () => {
    const d = grid();
    d.layout = setSeam(d.layout, "d1", "on");
    const c = only(d);
    expect(c.seam).toBe(true);
    expect(crossingStates(d.layout, innerRegion(d), d.wall, c)).toEqual(["x", "both"]);
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    const next = cycleCrossing(d.layout, innerRegion(d), d.wall, c);
    expect(next.state).toBe("both");
  });

  it("offers all three states on a plain crossing", () => {
    const d = grid();
    expect(crossingStates(d.layout, innerRegion(d), d.wall, only(d))).toEqual(["y", "x", "both"]);
  });

  it("refuses a flip the tree can't regroup", () => {
    // Right column cut left/right first, its left part then front/back: d3 meets d1 but
    // sits under an x-split that is not d1's neighbour along its whole length.
    const d = base();
    d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 100 }]);
    d.layout = splitCell(d.layout, "c2", "x", [{ mm: 40 }]);
    d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
    const c = crossings(d).find((x) => x.divider === "d1")!;
    expect(c).toBeDefined();
    expect(flipCrossing(d.layout, innerRegion(d), d.wall, c)).toBeUndefined();
    expect(crossingStates(d.layout, innerRegion(d), d.wall, c)).toEqual(["x", "both"]);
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
