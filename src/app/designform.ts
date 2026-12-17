import { innerRegion, refitDesign, wholeRegion, type Design } from "../core/index.js";

export type DesignRefit = (current: Design, next: Design) => Design;

export function createDesignRefit(): DesignRefit {
  let fitted: Design | undefined;
  return (current, next) => {
    if (wholeRegion(innerRegion(current))) fitted = current;
    return fitted ? refitDesign(fitted, next) : next;
  };
}
