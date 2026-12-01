// The inspector's compartment split: equal parts, at mm, or by ratio.
import { equalParts, type Position } from "../core/index.js";
import { MIN_PART_MM } from "./placement.js";

export type SplitSpec = { mode: "equal"; n: number } | { mode: "mm"; mm: number } | { mode: "ratio"; text: string };

export interface SplitPlan {
  positions: Position[];
  /** Inner length of each part, mm. */
  parts: number[];
  error?: string;
}

/** Parse "a:b" into the first part's share, or undefined. */
export function parseRatio(text: string): number | undefined {
  const m = text.match(/^\s*(\d+(?:\.\d+)?)\s*:\s*(\d+(?:\.\d+)?)\s*$/);
  if (!m) return undefined;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a > 0 && b > 0 ? a / (a + b) : undefined;
}

/** How a compartment `length` mm long (inside) splits, with dividers `wall` thick. */
export function planSplit(length: number, wall: number, spec: SplitSpec): SplitPlan {
  const tooSmall = (parts: number[]) => parts.some((p) => !(p >= MIN_PART_MM));
  if (spec.mode === "equal") {
    const n = Math.max(2, Math.floor(spec.n));
    const each = (length - (n - 1) * wall) / n;
    const parts = Array.from({ length: n }, () => each);
    return { positions: equalParts(n), parts, error: tooSmall(parts) ? `Parts would be under ${MIN_PART_MM} mm.` : undefined };
  }
  const free = length - wall;
  if (spec.mode === "mm") {
    const parts = [spec.mm, free - spec.mm];
    if (tooSmall(parts)) {
      const max = Math.round((free - MIN_PART_MM) * 10) / 10;
      return { positions: [], parts, error: `Use a value between ${MIN_PART_MM} and ${max} mm.` };
    }
    return { positions: [{ mm: spec.mm }], parts };
  }
  const f = parseRatio(spec.text);
  if (f === undefined) return { positions: [], parts: [], error: "Use two numbers like 3:5." };
  const parts = [f * free, (1 - f) * free];
  return { positions: [{ ratio: f }], parts, error: tooSmall(parts) ? `Parts would be under ${MIN_PART_MM} mm.` : undefined };
}
