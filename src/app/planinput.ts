import { insertSize, layoutOf, type Design, type GenerateResult, type Rect } from "../core/index.js";
import { pieceColors } from "./cellcolors.js";
import type { PlanInput, Selection } from "./plan.js";

export type PlanExtras = Partial<Pick<PlanInput, "preview" | "resize" | "pieceWalls" | "seamTaps">>;

export function planInput(d: Design, r: GenerateResult, selection: Selection, extras: PlanExtras = {}, laid = layoutOf(d), colors = pieceColors(d, r)): PlanInput {
  const raw = new Map<string, Rect>(laid.compartments.filter((c) => !c.empty).map((c) => [c.id, c]));
  const showTiles = r.tiles.length > 1 || r.tiles.some((t) => !t.fits);
  return {
    size: insertSize(d),
    cornerRadius: d.cornerRadius,
    wall: d.wall,
    tileGap: d.tileGap,
    compartments: r.layout.compartments,
    raw,
    colors,
    dividers: r.layout.dividers,
    segments: laid.segments,
    forcedSeams: r.seams.filter((s) => s.kind === "forced"),
    tiles: showTiles ? r.tiles.map((t) => ({ id: t.id, ...t.footprint, fits: t.fits })) : [],
    selection,
    preview: null,
    gaps: laid.compartments.filter((c) => c.empty),
    ...extras,
  };
}
