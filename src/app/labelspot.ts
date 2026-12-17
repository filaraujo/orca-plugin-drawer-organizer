import type { Rect } from "../core/index.js";
import type { ForcedSeam } from "./tileshape.js";

export const labelHalf = (text: string, k: number): { w: number; d: number } => ({ w: (text.length * 3.3 + 4) / k, d: 10 / k });

export function labelSpot(part: Rect, seams: readonly ForcedSeam[], half: { w: number; d: number }): { x: number; y: number } {
  const along = (lo: number, size: number, h: number, lines: number[]) => {
    const mid = lo + size / 2;
    const clear = (v: number) => v >= lo + h - 1e-9 && v <= lo + size - h + 1e-9 && lines.every((p) => Math.abs(v - p) >= h - 1e-9);
    const spots = [mid, ...lines.flatMap((p) => [p - h, p + h])].filter(clear);
    return spots.reduce((a, b) => (Math.abs(b - mid) < Math.abs(a - mid) - 1e-9 ? b : a), spots[0] ?? mid);
  };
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
