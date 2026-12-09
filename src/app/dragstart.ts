// Where a wall's drag starts from (#202). Some drags change the plan before
// they move it: an auto seam dragged becomes a seam. That change waits until
// the press has travelled, so a plain tap changes nothing and adds no undo step.
import type { LayoutNode } from "../core/index.js";

/** The layout a drag `deltaMm` long moves from: as stored while it hasn't moved, else with `prepare` applied. */
export function dragBase(stored: LayoutNode, prepare: ((l: LayoutNode) => LayoutNode) | undefined, deltaMm: number): LayoutNode {
  return deltaMm === 0 || !prepare ? stored : prepare(stored);
}
