// The Home screen's new-design card: a quick tile estimate and field checks.
import type { UserDefaults } from "../core/index.js";

type Fit = Pick<UserDefaults, "clearance" | "bedMargin">;

/** Tiles for the insert on a grid of usable-bed tiles, all turned the same way (either way); NaN with no usable bed. */
export function estimateTiles(drawer: { w: number; d: number }, bed: { w: number; d: number }, fit: Fit): number {
  const w = drawer.w - 2 * fit.clearance.x;
  const d = drawer.d - 2 * fit.clearance.y;
  const a = bed.w - 2 * fit.bedMargin;
  const b = bed.d - 2 * fit.bedMargin;
  if (!(a > 0 && b > 0)) return NaN;
  const grid = (tw: number, td: number) => Math.max(1, Math.ceil(w / tw)) * Math.max(1, Math.ceil(d / td));
  return Math.min(grid(a, b), grid(b, a));
}

export type NewDesignField = "w" | "d" | "h" | "bedW" | "bedD";

export const MIN_SIDE = 40;
export const MIN_HEIGHT = 10;
export const MIN_BED = 50;

/** The bed a new design starts with, until Settings has its own (#33). */
export const DEFAULT_BED = { w: 256, d: 256 };

/** A field's value; null when it's blank. */
type Entry = number | null;

/**
 * Fields below their minimum (or not a number) with one message per kind of
 * problem, and the blank fields: those block Create but aren't errors.
 */
export function newDesignProblems(input: {
  drawer: { w: Entry; d: Entry; h: Entry };
  bed: { w: Entry; d: Entry };
  /** Margin per bed side, mm; a bed it leaves no room on is a problem. */
  bedMargin?: number;
}): { fields: NewDesignField[]; missing: NewDesignField[]; messages: string[] } {
  const entries: [NewDesignField, Entry, number][] = [
    ["w", input.drawer.w, MIN_SIDE],
    ["d", input.drawer.d, MIN_SIDE],
    ["h", input.drawer.h, MIN_HEIGHT],
    ["bedW", input.bed.w, MIN_BED],
    ["bedD", input.bed.d, MIN_BED],
  ];
  const missing = entries.filter(([, v]) => v === null).map(([f]) => f);
  const below = entries.filter(([, v, min]) => v !== null && !(v >= min)).map(([f]) => f);
  const fields = [...below];
  // A bed big enough on its own, but not once the margin is taken off.
  const m = input.bedMargin ?? 0;
  const noRoom: NewDesignField[] = [];
  if (input.bed.w !== null && !fields.includes("bedW") && !(input.bed.w - 2 * m > 0)) noRoom.push("bedW");
  if (input.bed.d !== null && !fields.includes("bedD") && !(input.bed.d - 2 * m > 0)) noRoom.push("bedD");
  fields.push(...noRoom);
  const has = (...f: NewDesignField[]) => f.some((x) => fields.includes(x));
  const messages: string[] = [];
  if (has("w", "d")) messages.push(`Width and depth must be at least ${MIN_SIDE} mm.`);
  if (has("h")) messages.push(`Height must be at least ${MIN_HEIGHT} mm.`);
  if (below.includes("bedW") || below.includes("bedD")) messages.push(`Bed must be at least ${MIN_BED} × ${MIN_BED} mm.`);
  else if (noRoom.length) messages.push(`The ${m} mm bed margin leaves no room on this bed.`);
  return { fields, missing, messages };
}
