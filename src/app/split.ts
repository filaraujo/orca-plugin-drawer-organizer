// The inspector's compartment split: equal parts, at mm, or by ratio.
import { equalParts, type Axis, type Position, type Rect } from "../core/index.js";
import { MIN_PART_MM } from "./placement.js";

/** The equal-split count box takes 2 to 12. */
export const MIN_PARTS = 2;
export const MAX_PARTS = 12;

/** At mm: `mm` is the first part, or with `fromEnd` the second (measured from the far wall). */
export type SplitSpec = { mode: "equal"; n: number } | { mode: "mm"; mm: number; fromEnd?: boolean } | { mode: "ratio"; text: string };

export interface SplitPlan {
  positions: Position[];
  /** Inner length of each part, mm. */
  parts: number[];
  error?: string;
}

/** One side of a ratio as a number: plain, above 0, a comma for the decimal point; else NaN. */
const ratioSide = (s: string) => {
  const t = s.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(t) && Number(t) > 0 ? Number(t) : NaN;
};
export const isRatioSide = (s: string) => !Number.isNaN(ratioSide(s));

/** Parse "a:b" into the first part's share, or undefined. */
export function parseRatio(text: string): number | undefined {
  const sides = text.split(":").map(ratioSide);
  if (sides.length !== 2 || sides.some(Number.isNaN)) return undefined;
  const [a, b] = sides;
  return a / (a + b);
}

/** How a compartment `length` mm long (inside) splits, with dividers `wall` thick. */
export function planSplit(length: number, wall: number, spec: SplitSpec): SplitPlan {
  const tooSmall = (parts: number[]) => parts.some((p) => !(p >= MIN_PART_MM));
  if (spec.mode === "equal") {
    const n = spec.n;
    if (!(Number.isInteger(n) && n >= MIN_PARTS && n <= MAX_PARTS)) return { positions: [], parts: [], error: `${MIN_PARTS} to ${MAX_PARTS} parts.` };
    const each = (length - (n - 1) * wall) / n;
    const parts = Array.from({ length: n }, () => each);
    if (!tooSmall(parts)) return { positions: equalParts(n), parts };
    const fit = Math.min(MAX_PARTS, Math.floor((length + wall) / (MIN_PART_MM + wall)));
    return { positions: [], parts, error: fit < MIN_PARTS ? "Too small to split." : `Up to ${fit} parts.` };
  }
  const free = length - wall;
  if (spec.mode === "mm") {
    // Rounded so a typed second part stores a clean first part.
    const first = spec.fromEnd ? Math.round((free - spec.mm) * 1000) / 1000 : spec.mm;
    const parts = [first, free - first];
    const max = Math.round((free - MIN_PART_MM) * 10) / 10;
    if (spec.mm < MIN_PART_MM) return { positions: [], parts, error: `At least ${MIN_PART_MM} mm.` };
    if (spec.mm > free - MIN_PART_MM) return { positions: [], parts, error: `Up to ${max} mm.` };
    if (tooSmall(parts)) return { positions: [], parts, error: `Between ${MIN_PART_MM} and ${max} mm.` };
    return { positions: [{ mm: first }], parts };
  }
  const f = parseRatio(spec.text);
  if (f === undefined) return { positions: [], parts: [], error: "Use numbers above 0." };
  const parts = [f * free, (1 - f) * free];
  return { positions: [{ ratio: f }], parts, error: tooSmall(parts) ? `Parts would be under ${MIN_PART_MM} mm.` : undefined };
}

/** Where a split of compartment `cell` along `axis` would put its dividers: their centrelines, mm; null when it can't split. */
export function splitPreview(cell: Rect, wall: number, axis: Axis, spec: SplitSpec): { cell: Rect; axis: Axis; centres: number[] } | null {
  const len = axis === "x" ? cell.w : cell.d;
  const p = planSplit(len, wall, spec);
  if (p.error || !p.positions.length) return null;
  const free = len - p.positions.length * wall;
  const start = axis === "x" ? cell.x : cell.y;
  const centres = p.positions.map((at, k) => start + ("mm" in at ? at.mm : at.ratio * free) + k * wall + wall / 2);
  return { cell, axis, centres };
}
