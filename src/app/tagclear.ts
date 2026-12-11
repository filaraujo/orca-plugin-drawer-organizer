// Keeping a wall's height tag ("H29") off what else the plan writes (#242): the
// compartments' size labels, the tile ids and the other height tags. The tag
// slides along its wall, the least it can, to clear them.
import type { Box } from "./tileshape.js";

/** Room kept between a tag and a box it clears, px. */
const PAD = 2;

const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * How far to slide `tag` along `axis` ("x": left to right, "y": up and down), px, so it overlaps none of
 * `taken` (size labels, tile ids, tags placed before it): 0 when it already clears them, else the smallest
 * slide that does and keeps the tag within `range` along that axis (its wall's length). 0 when no slide does.
 */
export function tagSlide(tag: Box, axis: "x" | "y", range: readonly [number, number], taken: readonly Box[]): number {
  const [lo, hi] = axis === "x" ? (["l", "r"] as const) : (["t", "b"] as const);
  const moved = (d: number): Box => (axis === "x" ? { ...tag, l: tag.l + d, r: tag.r + d } : { ...tag, t: tag.t + d, b: tag.b + d });
  const clear = (d: number) => {
    const b = moved(d);
    return b[lo] >= Math.min(...range) - 1e-6 && b[hi] <= Math.max(...range) + 1e-6 && !taken.some((l) => overlaps(b, l));
  };
  if (!taken.some((l) => overlaps(tag, l))) return 0;
  // Just before or just past each box: one of them is the nearest place clear of all.
  const slides = taken.flatMap((l) => [l[lo] - tag[hi] - PAD, l[hi] - tag[lo] + PAD]).sort((a, b) => Math.abs(a) - Math.abs(b));
  return slides.find(clear) ?? 0;
}
