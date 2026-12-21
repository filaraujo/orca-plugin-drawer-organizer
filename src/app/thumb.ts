import { insertSize, notchSpan, planDesign, type Axis, type Design, type EffectiveNotch, type GenerateResult, type Rect } from "../core/index.js";
import { explodeLayout } from "./pieces.js";
import { pieceColoredCells, type ColoredCell } from "./cellcolors.js";

export interface ThumbBox {
  w: number;
  h: number;
  gap: number;
  stroke: number;
  radius: number;
}

export const EXAMPLE_THUMB: ThumbBox = { w: 138, h: 94, gap: 3, stroke: 2, radius: 2 };
export const ROW_THUMB: ThumbBox = { w: 82, h: 50, gap: 1, stroke: 1.25, radius: 0.5 };

const INK = "#2A3038";
const NOTCH = "#C3C9D0";

export interface DesignSummary {
  drawer: Design["drawer"];
  bed: Design["bed"];
  tiles: number | null;
  warnings: number;
  failed: boolean;
  thumb: string;
}

export interface ThumbInput {
  size: { w: number; d: number };
  tileGap: number;
  tiles: (Rect & { id: string })[];
  cells: ColoredCell[];
  dividers: { axis: Axis; x: number; y: number; w: number; d: number; seam: boolean; notches: readonly { along: number; notch: EffectiveNotch }[] }[];
}

const n = (v: number) => +v.toFixed(2);

export interface PlanShapes {
  w: number;
  h: number;
  pad: number;
  tiles: { l: number; r: number; t: number; b: number }[];
  cells: { tile: number; id: string; fill: string; x: number; y: number; w: number; h: number }[];
  bars: { tile: number; x1: number; y1: number; x2: number; y2: number }[];
  notches: { x: number; y: number; w: number; h: number }[];
}

export function planShapes({ size, tileGap, tiles, cells, dividers }: ThumbInput, box: ThumbBox): PlanShapes {
  const { gap, stroke } = box;
  const p = stroke / 2;
  const k = Math.min((box.w - 2 * p) / Math.max(size.w, 1), (box.h - 2 * p) / Math.max(size.d, 1));
  const X = (x: number) => x * k;
  const Y = (y: number) => (size.d - y) * k;

  const ex = explodeLayout(tiles, size, tileGap, 0);
  const cut = gap / 2 + p;
  const drawn = ex.tiles.map(({ region: g, outer: o }) => ({
    l: X(g.x0) + (o.left ? 0 : cut),
    r: X(g.x1) - (o.right ? 0 : cut),
    t: Y(g.y1) + (o.back ? 0 : cut),
    b: Y(g.y0) - (o.front ? 0 : cut),
  }));
  const parts: PlanShapes["cells"] = [];
  ex.tiles.forEach(({ region: g }, tile) => {
    const t = drawn[tile];
    for (const c of cells) {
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
    drawn.forEach((t, tile) => {
      const [lo, hi] = vertical ? [t.l, t.r] : [t.t, t.b];
      if (c < lo || c > hi) return;
      const [from, to] = vertical ? [Math.max(a, t.t), Math.min(b, t.b)] : [Math.max(a, t.l), Math.min(b, t.r)];
      if (to - from < 0.5) return;
      const [x1, y1, x2, y2] = vertical ? [c, from, c, to] : [from, c, to, c];
      bars.push({ tile, x1, y1, x2, y2 });
    });
    for (const { along, notch } of v.notches) {
      const m = vertical ? Y(along) : X(along);
      const onTile = drawn.some((t) => (vertical ? c >= t.l && c <= t.r && m >= t.t && m <= t.b : c >= t.t && c <= t.b && m >= t.l && m <= t.r));
      if (!onTile) continue;
      const len = notchSpan(notch) * k;
      const [x, y, w, h] = vertical ? [c - p, m - len / 2, stroke, len] : [m - len / 2, c - p, len, stroke];
      notches.push({ x, y, w, h });
    }
  }
  return { w: size.w * k + 2 * p, h: size.d * k + 2 * p, pad: p, tiles: drawn, cells: parts, bars, notches };
}

function thumbSvg(input: ThumbInput, box: ThumbBox): string {
  const { stroke, radius } = box;
  const { w: W, h: H, pad: p, tiles: drawn, cells, bars, notches } = planShapes(input, box);
  const parts: string[] = input.tiles.map((_, i) => {
    const b = drawn[i];
    return `<rect data-tile="" x="${n(b.l)}" y="${n(b.t)}" width="${n(Math.max(b.r - b.l, 0))}" height="${n(Math.max(b.b - b.t, 0))}" rx="${n(radius)}" fill="#fff" stroke="${INK}" stroke-width="${stroke}"/>`;
  });
  for (const c of cells) parts.push(`<rect data-cell="${c.id}" data-on="${c.tile}" x="${n(c.x)}" y="${n(c.y)}" width="${n(c.w)}" height="${n(c.h)}" fill="${c.fill}"/>`);
  for (const l of bars) parts.push(`<line data-div="" x1="${n(l.x1)}" y1="${n(l.y1)}" x2="${n(l.x2)}" y2="${n(l.y2)}" stroke="${INK}" stroke-width="${stroke}"/>`);
  for (const r of notches) parts.push(`<rect data-notch="" x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" fill="${NOTCH}"/>`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W)}" height="${n(H)}" viewBox="${n(-p)} ${n(-p)} ${n(W)} ${n(H)}" aria-hidden="true">` +
    `<rect x="${n(-p)}" y="${n(-p)}" width="${n(W)}" height="${n(H)}" fill="#fff"/>` +
    parts.join("") +
    `</svg>`
  );
}

export function planInput(d: Design, r: GenerateResult): ThumbInput {
  return {
    size: insertSize(d),
    tileGap: d.tileGap,
    tiles: r.tiles.map((t) => ({ id: t.id, ...t.footprint })),
    cells: pieceColoredCells(d, r),
    dividers: r.layout.dividers,
  };
}

export function summarize(d: Design, box: ThumbBox): DesignSummary {
  try {
    const r = planDesign(d);
    const thumb = thumbSvg(planInput(d, r), box);
    return { drawer: d.drawer, bed: d.bed, tiles: r.tiles.length, warnings: r.warnings.length, failed: false, thumb };
  } catch {
    let thumb = "";
    try {
      const size = insertSize(d);
      thumb = thumbSvg({ size, tileGap: 0, tiles: [{ id: "", x: 0, y: 0, w: size.w, d: size.d }], cells: [], dividers: [] }, box);
    } catch {
    }
    return { drawer: d.drawer, bed: d.bed, tiles: null, warnings: 0, failed: true, thumb };
  }
}
