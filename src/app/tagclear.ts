// Keeping a wall's height tag ("H29") off the compartments' size labels on the
// plan (#242): the tag slides along its wall, the least it can, to clear them.
import type { Box } from "./tileshape.js";

/** Room kept between a tag and a label it clears, px. */
const PAD = 2;

const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

/**
 * How far to slide `tag` along `axis` ("x": left to right, "y": up and down), px, so it overlaps none of
 * `labels`: 0 when it already clears them, else the smallest slide that does and keeps the tag within
 * `range` along that axis (its wall's length). 0 when no slide does.
 */
export function tagSlide(tag: Box, axis: "x" | "y", range: readonly [number, number], labels: readonly Box[]): number {
  const [lo, hi] = axis === "x" ? (["l", "r"] as const) : (["t", "b"] as const);
  const moved = (d: number): Box => (axis === "x" ? { ...tag, l: tag.l + d, r: tag.r + d } : { ...tag, t: tag.t + d, b: tag.b + d });
  const clear = (d: number) => {
    const b = moved(d);
    return b[lo] >= Math.min(...range) - 1e-6 && b[hi] <= Math.max(...range) + 1e-6 && !labels.some((l) => overlaps(b, l));
  };
  if (!labels.some((l) => overlaps(tag, l))) return 0;
  // Just before or just past each label: one of them is the nearest place clear of all.
  const slides = labels.flatMap((l) => [l[lo] - tag[hi] - PAD, l[hi] - tag[lo] + PAD]).sort((a, b) => Math.abs(a) - Math.abs(b));
  return slides.find(clear) ?? 0;
}
