// The Design tab's refit (#214): free pieces fitted to the drawer when its size, clearance
// or wall changes. A field left empty (NaN) leaves the drawer no inner region, so the
// pieces stay fitted to the last design that had one and refit from it when the field
// is filled again: typing over the Wall never loses where the pieces stood.
import { innerRegion, refitDesign, wholeRegion, type Design } from "../core/index.js";

/** `next`, a Design-tab draft of `current`, with its free pieces fitted to its drawer. One per open editor. */
export type DesignRefit = (current: Design, next: Design) => Design;

export function createDesignRefit(): DesignRefit {
  /** The last design with a whole inner region: the one the free pieces are fitted to. */
  let fitted: Design | undefined;
  return (current, next) => {
    if (wholeRegion(innerRegion(current))) fitted = current;
    return fitted ? refitDesign(fitted, next) : next;
  };
}
