import { newDesign, type CrossingRef, type Design, type LayoutNode } from "../src/core/index.js";
import { mapDividers } from "../src/core/layout.js";

/** A new design with full-height dividers and square junctions, for tests that measure other features against plain walls. */
export function plainDesign(name: string, drawer: Design["drawer"], bed: Design["bed"]): Design {
  const d = newDesign(name, drawer, bed);
  d.dividerDrop = 0;
  d.junction = { style: "none", size: 2 };
  return d;
}

/**
 * A crossing's pair as older files store it on the crossing's divider: in `links` the pair is joined (+), in `cuts`
 * it runs through and the divider is two walls there (—); in neither, the divider runs through. No wall moves.
 */
export function storeCrossing(root: LayoutNode, c: CrossingRef, as: "links" | "cuts" | "neither"): LayoutNode {
  const others = (list: readonly [string, string][] = []) => list.filter(([a, b]) => !((a === c.low && b === c.high) || (a === c.high && b === c.low)));
  return mapDividers(root, (v) => {
    if (v.id !== c.divider) return v;
    const { links: _links, cuts: _cuts, ...rest } = v;
    const links = others(v.links);
    const cuts = others(v.cuts);
    if (as === "links") links.push([c.low, c.high]);
    if (as === "cuts") cuts.push([c.low, c.high]);
    return { ...rest, ...(links.length ? { links } : {}), ...(cuts.length ? { cuts } : {}) };
  });
}

/**
 * Divider `dividerId`'s stretch between `cells` moved `offset` mm off its line, as older files store it (#148): the
 * editor no longer moves one, and opening such a file straightens it (#266). Offset 0 drops the entry.
 */
export function storeSegmentOffset(root: LayoutNode, dividerId: string, cells: [string, string], offset: number): LayoutNode {
  const key = `${cells[0]}|${cells[1]}`;
  return mapDividers(root, (v) => {
    if (v.id !== dividerId) return v;
    const { segments = [], ...rest } = v;
    const others = segments.filter((s) => `${s.cells[0]}|${s.cells[1]}` !== key);
    const next = offset === 0 ? others : [...others, { cells: [cells[0], cells[1]] as [string, string], offset }];
    return next.length ? { ...rest, segments: next } : rest;
  });
}

/** Compartment `id` merged into `into` (#182), as older files store it: the editor no longer merges cells, and opening such a file splits it into rectangles (#264, #278). */
export function storeInto(root: LayoutNode, id: string, into: string): LayoutNode {
  if (root.kind === "cell") return root.id === id ? { ...root, into } : root;
  return { ...root, children: root.children.map((c) => storeInto(c, id, into)) };
}
