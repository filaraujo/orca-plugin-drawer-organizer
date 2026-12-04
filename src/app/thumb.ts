// Design summaries for Home: size, tile count, problems and a thumbnail in the
// editor plan's look (front at the bottom): each tile in its tint, pulled
// apart on its seams and outlined; dark bars for dividers that are not seams;
// grey finger notches, on white. No text, no orange.
import { generate, insertSize, layoutOf, type Axis, type Design, type EffectiveNotch, type GenerateResult, type Rect } from "../core/index.js";
import { explodeLayout } from "./pieces.js";
import { tileColors } from "./tiles.js";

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
/** A design that doesn't generate: its layout on one neutral tile. */
const NEUTRAL = "#EEF0F3";

export interface DesignSummary {
  drawer: Design["drawer"];
  bed: Design["bed"];
  /** null when the design doesn't generate. */
  tiles: number | null;
  /** Problems (generate's warnings). */
  warnings: number;
  /** SVG markup. */
  thumb: string;
}

export interface ThumbInput {
  size: { w: number; d: number };
  tileGap: number;
  tiles: (Rect & { id: string; tint: string })[];
  dividers: { axis: Axis; x: number; y: number; w: number; d: number; seam: boolean; notch: EffectiveNotch | null }[];
}

const n = (v: number) => +v.toFixed(2);

/** A plan drawn into `box`: its size (px, outlines included), each tile's outline centreline and the divider bars and notches on them. */
export interface PlanShapes {
  w: number;
  h: number;
  /** Half the outline: the drawing's origin is this far inside its top-left corner. */
  pad: number;
  tiles: { l: number; r: number; t: number; b: number }[];
  /** Dark bars for dividers that are not seams, one per tile crossed (`tile` = index), kept off the seam gaps. */
  bars: { tile: number; x1: number; y1: number; x2: number; y2: number }[];
  notches: { x: number; y: number; w: number; h: number }[];
}

/** Lay the plan out in `box` (front at the bottom): tiles pulled apart on their seams by `box.gap`. */
export function planShapes({ size, tileGap, tiles, dividers }: ThumbInput, box: ThumbBox): PlanShapes {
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
    const m = (a + b) / 2;
    // On a tile only: never in a seam gap.
    const onTile = drawn.some((t) => (vertical ? c >= t.l && c <= t.r && m >= t.t && m <= t.b : c >= t.t && c <= t.b && m >= t.l && m <= t.r));
    if (v.notch && onTile) {
      const len = v.notch.width * k;
      const [x, y, w, h] = vertical ? [c - p, m - len / 2, stroke, len] : [m - len / 2, c - p, len, stroke];
      notches.push({ x, y, w, h });
    }
  }
  return { w: size.w * k + 2 * p, h: size.d * k + 2 * p, pad: p, tiles: drawn, bars, notches };
}

/** SVG markup of the plan, fitted to `box`. */
function thumbSvg(input: ThumbInput, box: ThumbBox): string {
  const { stroke } = box;
  const { w: W, h: H, pad: p, tiles: drawn, bars, notches } = planShapes(input, box);
  const parts: string[] = input.tiles.map((t, i) => {
    const b = drawn[i];
    return `<rect data-tile="" x="${n(b.l)}" y="${n(b.t)}" width="${n(Math.max(b.r - b.l, 0))}" height="${n(Math.max(b.b - b.t, 0))}" rx="${n(stroke)}" fill="${t.tint}" stroke="${INK}" stroke-width="${stroke}"/>`;
  });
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

/** The plan input for a generated design: its tiles in their tints and its dividers. */
export function planInput(d: Design, r: GenerateResult): ThumbInput {
  return {
    size: insertSize(d),
    tileGap: d.tileGap,
    tiles: r.tiles.map((t, i) => ({ id: t.id, ...t.footprint, tint: tileColors(i).tint })),
    dividers: r.layout.dividers.map((v) => ({ ...v, notch: v.effectiveNotch })),
  };
}

/** Summary of a design for Home (generates it). */
export function summarize(d: Design, box: ThumbBox): DesignSummary {
  try {
    const r = generate(d);
    const thumb = thumbSvg(planInput(d, r), box);
    return { drawer: d.drawer, bed: d.bed, tiles: r.tiles.length, warnings: r.warnings.length, thumb };
  } catch {
    let thumb = "";
    try {
      const size = insertSize(d);
      const dividers = layoutOf(d).dividers.map((v) => ({ ...v, seam: false, notch: null }));
      thumb = thumbSvg({ size, tileGap: 0, tiles: [{ id: "", x: 0, y: 0, w: size.w, d: size.d, tint: NEUTRAL }], dividers }, box);
    } catch {
      // unreadable layout: no thumbnail
    }
    return { drawer: d.drawer, bed: d.bed, tiles: null, warnings: 0, thumb };
  }
}
