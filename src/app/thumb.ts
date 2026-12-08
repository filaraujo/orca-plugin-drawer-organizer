// Design summaries for Home: size, tile count, warnings, whether it generates and a thumbnail in the
// editor plan's look (front at the bottom): each tile pulled apart on its seams
// and outlined; compartments in their colours (one per printed piece), the same on every tile it
// spans (no tile tints, #100, #105); dark bars for dividers that are not seams;
// grey finger notches, on white. No text, no orange.
import { generate, insertSize, type Axis, type Design, type EffectiveNotch, type GenerateResult, type GeneratedDivider, type Rect } from "../core/index.js";
import { explodeLayout } from "./pieces.js";
import { pieceColoredCells, type ColoredCell } from "./cellcolors.js";
import { floorRects, notchCentre, wallPieces } from "./floorshape.js";

/** Where a thumbnail goes: the box it fits (px), the white gap on seams and the outline / divider weight (px). */
export interface ThumbBox {
  w: number;
  h: number;
  gap: number;
  stroke: number;
}

/** Example cards: inside the 118 px plan strip, about 12 px clear all round. */
export const EXAMPLE_THUMB: ThumbBox = { w: 138, h: 94, gap: 3, stroke: 2 };
/** Your designs: a row's thumbnail (inside its 92 × 60 frame). */
export const ROW_THUMB: ThumbBox = { w: 78, h: 46, gap: 2, stroke: 1.5 };

const INK = "#2A3038";
const NOTCH = "#C3C9D0";

export interface DesignSummary {
  drawer: Design["drawer"];
  bed: Design["bed"];
  /** null when the design doesn't generate. */
  tiles: number | null;
  /** generate's warnings. */
  warnings: number;
  /** True when the design doesn't generate. */
  failed: boolean;
  /** SVG markup. */
  thumb: string;
}

export interface ThumbInput {
  size: { w: number; d: number };
  tileGap: number;
  tiles: (Rect & { id: string })[];
  /** The compartments as laid out, with their colours. */
  cells: ColoredCell[];
  /** `notchAt`: where along it the notch is centred, mm, when not its middle (a stepped wall's piece, #152). */
  dividers: { axis: Axis; x: number; y: number; w: number; d: number; seam: boolean; notch: EffectiveNotch | null; notchAt?: number }[];
}

const n = (v: number) => +v.toFixed(2);

/** A plan drawn into `box`: its size (px, outlines included), each tile's outline centreline and the divider bars and notches on them. */
export interface PlanShapes {
  w: number;
  h: number;
  /** Half the outline: the drawing's origin is this far inside its top-left corner. */
  pad: number;
  tiles: { l: number; r: number; t: number; b: number }[];
  /** Each compartment's part on each tile it spans (`tile` = index), inside that tile's outline, in its compartment's colour. */
  cells: { tile: number; id: string; fill: string; x: number; y: number; w: number; h: number }[];
  /** Dark bars for dividers that are not seams, one per tile crossed (`tile` = index), kept off the seam gaps. */
  bars: { tile: number; x1: number; y1: number; x2: number; y2: number }[];
  notches: { x: number; y: number; w: number; h: number }[];
}

/** Lay the plan out in `box` (front at the bottom): tiles pulled apart on their seams by `box.gap`. */
export function planShapes({ size, tileGap, tiles, cells, dividers }: ThumbInput, box: ThumbBox): PlanShapes {
  const { gap, stroke } = box;
  const p = stroke / 2;
  const k = Math.min((box.w - 2 * p) / Math.max(size.w, 1), (box.h - 2 * p) / Math.max(size.d, 1));
  const X = (x: number) => x * k;
  const Y = (y: number) => (size.d - y) * k;

  // Each tile's outline centreline: its share of the drawer, pulled in by half the gap and half the outline on cut edges.
  const ex = explodeLayout(tiles, size, tileGap, 0);
  const cut = gap / 2 + p;
  const drawn = ex.tiles.map(({ region: g, outer: o }) => ({
    l: X(g.x0) + (o.left ? 0 : cut),
    r: X(g.x1) - (o.right ? 0 : cut),
    t: Y(g.y1) + (o.back ? 0 : cut),
    b: Y(g.y0) - (o.front ? 0 : cut),
  }));
  // Compartments: their part on each tile, inside its outline; one colour across tiles.
  const parts: PlanShapes["cells"] = [];
  ex.tiles.forEach(({ region: g }, tile) => {
    const t = drawn[tile];
    for (const c of cells.flatMap((cell) => floorRects(cell).map((r) => ({ ...r, id: cell.id, color: cell.color })))) {
      const l = Math.max(X(Math.max(c.x, g.x0)), t.l + p);
      const r = Math.min(X(Math.min(c.x + c.w, g.x1)), t.r - p);
      const top = Math.max(Y(Math.min(c.y + c.d, g.y1)), t.t + p);
      const b = Math.min(Y(Math.max(c.y, g.y0)), t.b - p);
      if (r - l > 0.01 && b - top > 0.01) parts.push({ tile, id: c.id, fill: c.color.tint, x: l, y: top, w: r - l, h: b - top });
    }
  });
  const bars: PlanShapes["bars"] = [];
  const notches: PlanShapes["notches"] = [];
  for (const v of dividers) {
    if (v.seam) continue;
    const vertical = v.axis === "x";
    const c = vertical ? X(v.x + v.w / 2) : Y(v.y + v.d / 2);
    const [a, b] = vertical ? [Y(v.y + v.d), Y(v.y)] : [X(v.x), X(v.x + v.w)];
    // One bar per tile it crosses, kept off the seam gaps.
    drawn.forEach((t, tile) => {
      const [lo, hi] = vertical ? [t.l, t.r] : [t.t, t.b];
      if (c < lo || c > hi) return;
      const [from, to] = vertical ? [Math.max(a, t.t), Math.min(b, t.b)] : [Math.max(a, t.l), Math.min(b, t.r)];
      if (to - from < 0.5) return;
      const [x1, y1, x2, y2] = vertical ? [c, from, c, to] : [from, c, to, c];
      bars.push({ tile, x1, y1, x2, y2 });
    });
    const m = v.notchAt === undefined ? (a + b) / 2 : vertical ? Y(v.notchAt) : X(v.notchAt);
    // On a tile only: never in a seam gap.
    const onTile = drawn.some((t) => (vertical ? c >= t.l && c <= t.r && m >= t.t && m <= t.b : c >= t.t && c <= t.b && m >= t.l && m <= t.r));
    if (v.notch && onTile) {
      const len = v.notch.width * k;
      const [x, y, w, h] = vertical ? [c - p, m - len / 2, stroke, len] : [m - len / 2, c - p, len, stroke];
      notches.push({ x, y, w, h });
    }
  }
  return { w: size.w * k + 2 * p, h: size.d * k + 2 * p, pad: p, tiles: drawn, cells: parts, bars, notches };
}

/** SVG markup of the plan, fitted to `box`. */
function thumbSvg(input: ThumbInput, box: ThumbBox): string {
  const { stroke } = box;
  const { w: W, h: H, pad: p, tiles: drawn, cells, bars, notches } = planShapes(input, box);
  const parts: string[] = input.tiles.map((_, i) => {
    const b = drawn[i];
    return `<rect data-tile="" x="${n(b.l)}" y="${n(b.t)}" width="${n(Math.max(b.r - b.l, 0))}" height="${n(Math.max(b.b - b.t, 0))}" rx="${n(stroke)}" fill="#fff" stroke="${INK}" stroke-width="${stroke}"/>`;
  });
  for (const c of cells) parts.push(`<rect data-cell="${c.id}" data-on="${c.tile}" x="${n(c.x)}" y="${n(c.y)}" width="${n(c.w)}" height="${n(c.h)}" fill="${c.fill}"/>`);
  for (const l of bars) parts.push(`<line data-div="" x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${INK}" stroke-width="${stroke}"/>`);
  for (const r of notches) parts.push(`<rect data-notch="" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" fill="${NOTCH}"/>`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W)}" height="${n(H)}" viewBox="${n(-p)} ${n(-p)} ${n(W)} ${n(H)}" aria-hidden="true">` +
    // White behind the plan: seam gaps stay white whatever the plan sits on.
    `<rect x="${n(-p)}" y="${n(-p)}" width="${n(W)}" height="${n(H)}" fill="#fff"/>` +
    parts.join("") +
    `</svg>`
  );
}

/** The plan input for a generated design: its tiles, its compartments in their colours and its dividers. */
export function planInput(d: Design, r: GenerateResult): ThumbInput {
  return {
    size: insertSize(d),
    tileGap: d.tileGap,
    tiles: r.tiles.map((t) => ({ id: t.id, ...t.footprint })),
    cells: pieceColoredCells(d, r),
    // A stepped wall (#149) piece by piece; on a seam divider only its pieces off the seam's line.
    // Its notch stays centred on the wall's middle, on the segment there, as the generator cuts it.
    dividers: r.layout.dividers.flatMap((v): ThumbInput["dividers"] => {
      if (v.parts) return partBars(v);
      if (!v.pieces?.length) return [{ ...v, notch: v.effectiveNotch }];
      const vertical = v.axis === "x";
      const line = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      const mid = notchCentre(v);
      const along = (r: Rect): [number, number] => (vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
      const pieces = wallPieces(v);
      const holder = pieces.find(({ axis, rect }) => axis === v.axis && along(rect)[0] <= mid && mid <= along(rect)[1]);
      return pieces.map(({ axis, rect }) => {
        const onLine = axis === v.axis && Math.abs((axis === "x" ? rect.x + rect.w / 2 : rect.y + rect.d / 2) - line) < 1e-6;
        const notched = v.effectiveNotch && holder?.rect === rect;
        return { axis, ...rect, seam: v.seam && onLine, notch: notched ? v.effectiveNotch : null, ...(notched ? { notchAt: mid } : {}) };
      });
    }),
  };
}

/**
 * A wall cut at crossings into parts with settings of their own (#188), as the
 * plan input draws it: each part's stretch of its pieces, with its own notch
 * (centred on the part) and seam. The stretch between two parts goes with the one before.
 */
function partBars(v: GeneratedDivider): ThumbInput["dividers"] {
  const parts = v.parts!;
  const vertical = v.axis === "x";
  const line = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
  const along = (r: Rect): [number, number] => (vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
  return wallPieces(v).flatMap(({ axis, rect }) => {
    if (axis !== v.axis) return [{ axis, ...rect, seam: false, notch: null }];
    const onLine = Math.abs((vertical ? rect.x + rect.w / 2 : rect.y + rect.d / 2) - line) < 1e-6;
    const [b0, b1] = along(rect);
    return parts.flatMap((q, k) => {
      const lo = Math.max(b0, k === 0 ? -Infinity : q.from);
      const hi = Math.min(b1, k === parts.length - 1 ? Infinity : parts[k + 1].from);
      if (hi - lo <= 1e-6) return [];
      const r = vertical ? { ...rect, y: lo, d: hi - lo } : { ...rect, x: lo, w: hi - lo };
      const mid = q.notchAt ?? (q.from + q.to) / 2;
      const notched = !!q.effectiveNotch && lo <= mid && mid <= hi;
      return [{ axis, ...r, seam: q.seam && onLine, notch: notched ? q.effectiveNotch : null, ...(notched ? { notchAt: mid } : {}) }];
    });
  });
}

/** Summary of a design for Home (generates it). */
export function summarize(d: Design, box: ThumbBox): DesignSummary {
  try {
    const r = generate(d);
    const thumb = thumbSvg(planInput(d, r), box);
    return { drawer: d.drawer, bed: d.bed, tiles: r.tiles.length, warnings: r.warnings.length, failed: false, thumb };
  } catch {
    let thumb = "";
    try {
      // The drawer's outline only (#130): no tiles to draw, so no compartments or dividers either.
      const size = insertSize(d);
      thumb = thumbSvg({ size, tileGap: 0, tiles: [{ id: "", x: 0, y: 0, w: size.w, d: size.d }], cells: [], dividers: [] }, box);
    } catch {
      // unreadable size: no thumbnail
    }
    return { drawer: d.drawer, bed: d.bed, tiles: null, warnings: 0, failed: true, thumb };
  }
}
