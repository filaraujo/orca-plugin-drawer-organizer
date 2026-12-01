// The Home screen's new-design card: a quick tile estimate and field checks.
import type { UserDefaults } from "../core/index.js";

type Fit = Pick<UserDefaults, "clearance" | "bedMargin">;

/** Tiles for the insert on a grid of usable-bed tiles, all turned the same way (either way). */
export function estimateTiles(drawer: { w: number; d: number }, bed: { w: number; d: number }, fit: Fit): number {
  const w = drawer.w - 2 * fit.clearance.x;
  const d = drawer.d - 2 * fit.clearance.y;
  const a = bed.w - 2 * fit.bedMargin;
  const b = bed.d - 2 * fit.bedMargin;
  const grid = (tw: number, td: number) => Math.max(1, Math.ceil(w / tw)) * Math.max(1, Math.ceil(d / td));
  return Math.min(grid(a, b), grid(b, a));
}

export type NewDesignField = "w" | "d" | "h" | "bedW" | "bedD";

export const MIN_SIDE = 40;
export const MIN_HEIGHT = 10;
export const MIN_BED = 50;

/** Fields below their minimum (or empty), and one message per kind of problem. */
export function newDesignProblems(input: {
  drawer: { w: number; d: number; h: number };
  bed: { w: number; d: number };
}): { fields: NewDesignField[]; messages: string[] } {
  const below = (v: number, min: number) => !(v >= min);
  const checks: [NewDesignField, boolean][] = [
    ["w", below(input.drawer.w, MIN_SIDE)],
    ["d", below(input.drawer.d, MIN_SIDE)],
    ["h", below(input.drawer.h, MIN_HEIGHT)],
    ["bedW", below(input.bed.w, MIN_BED)],
    ["bedD", below(input.bed.d, MIN_BED)],
  ];
  const fields = checks.filter(([, bad]) => bad).map(([f]) => f);
  const has = (...f: NewDesignField[]) => f.some((x) => fields.includes(x));
  const messages: string[] = [];
  if (has("w", "d")) messages.push(`Width and depth must be at least ${MIN_SIDE} mm.`);
  if (has("h")) messages.push(`Height must be at least ${MIN_HEIGHT} mm.`);
  if (has("bedW", "bedD")) messages.push(`Bed must be at least ${MIN_BED} × ${MIN_BED} mm.`);
  return { fields, messages };
}
