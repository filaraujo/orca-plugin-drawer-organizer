// Where a compartment's size label sits on the plan (#244): the middle of its
// largest floor part, moved just off any floor seam that runs through it, so
// the seam's dashes never strike the label through.
import type { Rect } from "../core/index.js";
import type { ForcedSeam } from "./tileshape.js";

/** A size label's half width and half height, mm, at `k` px per mm: its text and a little room round it. */
export const labelHalf = (text: string, k: number): { w: number; d: number } => ({ w: (text.length * 3.3 + 4) / k, d: 10 / k });

/**
 * The label's centre, mm, in `part`: its middle, or the nearest spot clear of every floor seam
 * crossing `part` by `half` (labelHalf). Each axis on its own; where no spot clears, the middle.
 */
export function labelSpot(part: Rect, seams: readonly ForcedSeam[], half: { w: number; d: number }): { x: number; y: number } {
  /** The spot along `axis` (x: across vertical seams), the seams across it at `lines`. */
  const along = (lo: number, size: number, h: number, lines: number[]) => {
    const mid = lo + size / 2;
    const clear = (v: number) => v >= lo + h - 1e-9 && v <= lo + size - h + 1e-9 && lines.every((p) => Math.abs(v - p) >= h - 1e-9);
    const spots = [mid, ...lines.flatMap((p) => [p - h, p + h])].filter(clear);
    return spots.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) - 1e-9 ? b : a), spots[0] ?? mid);
  };
  /** Seams on `axis` with their line inside `part` and their span over it. */
  const crossing = (axis: "x" | "y") =>
    seams
      .filter((f) => f.axis === axis)
      .filter((f) => {
        const [lo, size, o0, oSize] = axis === "x" ? [part.x, part.w, part.y, part.d] : [part.y, part.d, part.x, part.w];
        return f.position > lo && f.position < lo + size && Math.min(f.span[1], o0 + oSize) - Math.max(f.span[0], o0) > 0;
      })
      .map((f) => f.position);
  return { x: along(part.x, part.w, half.w, crossing("x")), y: along(part.y, part.d, half.d, crossing("y")) };
}
