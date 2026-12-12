// Joined walls from one pass over the crossings (#272): the same walls the pass per divider found.
import { describe, expect, it } from "vitest";
import { TEMPLATES } from "../src/app/templates.js";
import { crossingsOf, equalParts, flipCrossing, joinedWall, layoutOf, loadDesign, newDesign, splitCell, type Crossing, type Design } from "../src/core/index.js";
import { joinedWalls } from "../src/core/crossings.js";
import { computeLayout, type ComputedLayout, type LayoutNode } from "../src/core/layout.js";
import { innerRegion } from "../src/core/design.js";
import { storeCrossing } from "./fixtures.js";

/** `joinedWall` as it was before #272: a pass over every crossing for the one divider. */
function oldJoinedWall(root: LayoutNode, layout: ComputedLayout, dividerId: string): string[] {
  const next = new Map<string, string[]>();
  for (const c of crossingsOf(root, layout)) {
    if (c.state === c.axis) continue;
    next.set(c.low, [...(next.get(c.low) ?? []), c.high]);
    next.set(c.high, [...(next.get(c.high) ?? []), c.low]);
  }
  const seen = new Set([dividerId]);
  const todo = [dividerId];
  while (todo.length) for (const id of next.get(todo.pop()!) ?? []) if (!seen.has(id)) seen.add(id), todo.push(id);
  return layout.dividers.filter((d) => seen.has(d.id)).map((d) => d.id);
}

/** The tile plan's joined walls as they were before #272: `oldJoinedWall` per divider. */
function oldJoinedWalls(root: LayoutNode, laid: ComputedLayout): string[][] {
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const v of laid.dividers) {
    if (seen.has(v.id)) continue;
    const ids = oldJoinedWall(root, laid, v.id);
    ids.forEach((id) => seen.add(id));
    if (ids.length > 1) out.push(ids);
  }
  return out;
}

function expectSame(d: Design, label: string) {
  const laid = layoutOf(d);
  expect(joinedWalls(d.layout, laid), label).toEqual(oldJoinedWalls(d.layout, laid));
  for (const v of laid.dividers) expect(joinedWall(d.layout, laid, v.id), `${label} ${v.id}`).toEqual(oldJoinedWall(d.layout, laid, v.id));
  expect(joinedWall(d.layout, laid, "nope"), label).toEqual(oldJoinedWall(d.layout, laid, "nope"));
}

/** A grid of `cols` columns, each cut into `rows` rows: its row dividers cross the columns in line. */
function grid(cols: number, rows: number): Design {
  const d = newDesign("grid", { w: 400, d: 300, h: 40 }, { w: 256, d: 256 });
  let layout = splitCell(d.layout, "c1", "x", equalParts(cols));
  for (const c of computeLayout(layout, innerRegion(d), d.wall).compartments.map((c) => c.id)) layout = splitCell(layout, c, "y", equalParts(rows));
  return { ...d, layout };
}

/** The crossing joined (+), the divider running through, or the pair running through: a flip where the tree can regroup, else a crossing cut. */
function setState(d: Design, c: Crossing, k: number): LayoutNode {
  if (k === 0) return storeCrossing(d.layout, c, "links");
  if (k === 1) return storeCrossing(d.layout, c, "neither");
  return flipCrossing(d.layout, innerRegion(d), d.wall, c) ?? storeCrossing(d.layout, c, "cuts");
}

/** A seeded sequence in [0, 1) (mulberry32). */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("joinedWalls (#272)", () => {
  for (const t of TEMPLATES) it(`${t.name}: the same walls as a pass per divider`, () => expectSame(loadDesign(t.text), t.name));

  for (const [cols, rows] of [
    [2, 2],
    [3, 3],
    [4, 3],
    [5, 5],
  ] as const) {
    it(`${cols} × ${rows} grid with links, cuts and flips: the same walls as a pass per divider`, () => {
      const next = random(cols * 31 + rows);
      let d = grid(cols, rows);
      expectSame(d, "plain");
      let [changed, joined] = [0, 0];
      for (let step = 0; step < 40; step++) {
        const all = crossingsOf(d.layout, layoutOf(d));
        if (!all.length) break;
        const c = all[Math.floor(next() * all.length)];
        const layout = setState(d, c, Math.floor(next() * 3));
        if (layoutOf({ ...d, layout }).problems.length) continue;
        d = { ...d, layout };
        changed++;
        if (joinedWalls(d.layout, layoutOf(d)).length) joined++;
        expectSame(d, `step ${step}`);
      }
      expect(changed).toBeGreaterThan(5);
      // Walls joined across crossings, so the comparison saw more than single dividers.
      expect(joined).toBeGreaterThan(0);
    });
  }
});
