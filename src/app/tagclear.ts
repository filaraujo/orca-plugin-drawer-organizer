import type { Box } from "./tileshape.js";

const PAD = 2;

const overlaps = (a: Box, b: Box) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

export function tagSlide(tag: Box, axis: "x" | "y", range: readonly [number, number], taken: readonly Box[]): number {
  const [lo, hi] = axis === "x" ? (["l", "r"] as const) : (["t", "b"] as const);
  const moved = (d: number): Box => (axis === "x" ? { ...tag, l: tag.l + d, r: tag.r + d } : { ...tag, t: tag.t + d, b: tag.b + d });
  const clear = (d: number) => {
    const b = moved(d);
    return b[lo] >= Math.min(...range) - 1e-6 && b[hi] <= Math.max(...range) + 1e-6 && !taken.some((l) => overlaps(b, l));
  };
  if (!taken.some((l) => overlaps(tag, l))) return 0;
  const slides = taken.flatMap((l) => [l[lo] - tag[hi] - PAD, l[hi] - tag[lo] + PAD]).sort((a, b) => Math.abs(a) - Math.abs(b));
  return slides.find(clear) ?? 0;
}
