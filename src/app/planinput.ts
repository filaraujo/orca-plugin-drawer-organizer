// What the plan draws for a design (#236): the design-only part of the plan's
// input, pure, so the editor and the plan stories (src/scenarios) draw the same.
// The editor adds its own marks (split preview, Size rows, joined walls, piece
// wall grips, seam taps) through `extras`.
import { insertSize, layoutOf, mergedCells, type Design, type GenerateResult, type Rect } from "../core/index.js";
import { pieceColors } from "./cellcolors.js";
import { seamFloorSpans } from "./floorshape.js";
import type { PlanInput, Selection } from "./plan.js";

/** The editor-only parts of a plan's input: none by default. */
export type PlanExtras = Partial<Pick<PlanInput, "preview" | "resize" | "joined" | "joinedSegments" | "pieceWalls" | "seamTaps">>;

/**
 * The plan's input for design `d`, generated as `r`, with `selection` (a piece selection's compartments as they are now).
 * `laid` and `colors`: `d`'s layout and piece colours, when the caller has them already (plansession.ts, once per design).
 */
export function planInput(d: Design, r: GenerateResult, selection: Selection, extras: PlanExtras = {}, laid = layoutOf(d), colors = pieceColors(d, r)): PlanInput {
  const raw = new Map<string, Rect & { parts?: Rect[] }>(laid.compartments.filter((c) => !c.empty).map((c) => [c.id, c]));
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
    floorSeams: r.seams.flatMap((s) => {
      const v = s.kind === "divider" ? r.layout.dividers.find((v) => v.id === s.dividerId) : undefined;
      return v ? seamFloorSpans(v, s.position, s.span, d.tileGap / 2 + d.wall).map((span) => ({ axis: s.axis, position: s.position, span })) : [];
    }),
    tiles: showTiles ? r.tiles.map((t) => ({ id: t.id, ...t.footprint, fits: t.fits })) : [],
    selection,
    preview: null,
    merged: new Set(mergedCells(d.layout).keys()),
    gaps: laid.compartments.filter((c) => c.empty),
    ...extras,
  };
}
