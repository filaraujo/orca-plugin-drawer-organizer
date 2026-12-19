import type { Rect } from "../core/index.js";
import { CELL_PALETTE } from "./cellcolors.js";

export type MarkKind = "seam" | "forced" | "notch" | "height" | "shrunk";

export interface MarkInput {
  tiles: unknown[];
  forcedSeams: unknown[];
  dividers: { notches?: readonly unknown[]; height?: number }[];
  compartments: (Rect & { id: string })[];
  raw: Map<string, Rect>;
}

export const isShrunk = (c: Rect, raw: Rect | undefined) => !!raw && (Math.abs(raw.w - c.w) > 1e-6 || Math.abs(raw.d - c.d) > 1e-6);

export function planMarks(input: MarkInput): MarkKind[] {
  const shows: Record<MarkKind, boolean> = {
    seam: input.tiles.length > 1,
    forced: input.forcedSeams.length > 0,
    notch: input.dividers.some((v) => !!v.notches?.length),
    height: input.dividers.some((v) => v.height !== undefined),
    shrunk: input.compartments.some((c) => isShrunk(c, input.raw.get(c.id))),
  };
  return (Object.keys(shows) as MarkKind[]).filter((k) => shows[k]);
}

export const MARK_NAMES: Record<MarkKind, string> = {
  seam: "Tile seam",
  forced: "Floor seam",
  notch: "Finger notch",
  height: "Custom height",
  shrunk: "Shrunk size",
};

export const SWATCH_COLORS: Partial<Record<MarkKind, [string, string]>> = {
  seam: [CELL_PALETTE[0].tint, CELL_PALETTE[1].tint],
  forced: [CELL_PALETTE[0].tint, CELL_PALETTE[0].tint],
};
