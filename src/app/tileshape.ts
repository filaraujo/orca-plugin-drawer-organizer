// A tile drawn as its own piece in the plan, in plan px (front at the bottom):
// pulled in by half the seam gap on each cut edge, white over its half of the
// gap, and walled all round except where a forced floor seam runs.
import type { Axis, Rect } from "../core/index.js";
import type { ExplodedTile } from "./pieces.js";

/** White gap shown along every tile seam, px. */
export const SEAM_GAP_PX = 5;
/** A seam lies on a tile edge within this, mm. */
const ON_EDGE = 0.5;
/** A rectangle in plan px: left, top, right, bottom. */
export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** A forced floor seam: its centreline (`axis` "x": front to back at x = position) and extent, mm. */
export interface ForcedSeam {
  axis: Axis;
  position: number;
  span: [number, number];
}

type Tile = Pick<ExplodedTile, "region" | "outer" | "dx" | "dy">;
type Span = [number, number];
type Pt = [number, number];

/** The tile's share of the drawer in plan px, moved by its shift. */
function regionPx({ region: g, dx, dy }: Tile, X: (x: number) => number, Y: (y: number) => number): Box {
  return { l: X(g.x0 + dx), r: X(g.x1 + dx), t: Y(g.y1 + dy), b: Y(g.y0 + dy) };
}

/**
 * A tile as drawn, in plan px: `drawn` (pulled in by half the gap on each cut
 * edge), the white `strips` over its half of each gap, and its `wall` path
 * (the centreline of a `stroke`-wide wall, open along forced seams).
 */
export function tilePiece(
  tile: Tile,
  forced: ForcedSeam[],
  X: (x: number) => number,
  Y: (y: number) => number,
  opts: { radius: number; stroke: number },
): { drawn: Box; strips: Box[]; wall: string } {
  const g = regionPx(tile, X, Y);
  const o = tile.outer;
  const half = SEAM_GAP_PX / 2;
  const drawn = {
    l: o.left ? g.l : g.l + half,
    r: o.right ? g.r : g.r - half,
    t: o.back ? g.t : g.t + half,
    b: o.front ? g.b : g.b - half,
  };
  // This tile's half of each seam gap, along the whole region edge so crossing gaps meet.
  const strips: Box[] = [];
  if (!o.left) strips.push({ ...g, r: drawn.l });
  if (!o.right) strips.push({ ...g, l: drawn.r });
  if (!o.back) strips.push({ ...g, b: drawn.t });
  if (!o.front) strips.push({ ...g, t: drawn.b });

  // Open stretches of each edge (px along it): where a forced seam runs on it.
  const { region: rg, dx, dy } = tile;
  const open = (axis: Axis, at: number, cut: boolean): Span[] => {
    if (cut) return [];
    const [lo, hi] = axis === "x" ? [rg.y0, rg.y1] : [rg.x0, rg.x1];
    const px = (v: number) => (axis === "x" ? Y(v + dy) : X(v + dx));
    return forced
      .filter((f) => f.axis === axis && Math.abs(f.position - at) < ON_EDGE)
      .map((f): Span => [Math.max(f.span[0], lo), Math.min(f.span[1], hi)])
      .filter(([a, b]) => b > a)
      .map(([a, b]): Span => [Math.min(px(a), px(b)), Math.max(px(a), px(b))]);
  };
  const wall = wallPath(drawn, o, opts.radius, opts.stroke, {
    left: open("x", rg.x0, o.left),
    right: open("x", rg.x1, o.right),
    back: open("y", rg.y1, o.back),
    front: open("y", rg.y0, o.front),
  });
  return { drawn, strips, wall };
}

/** SVG path of a rectangle with its own radius at each corner: top-left, top-right, bottom-right, bottom-left. */
export function roundRect(x: number, y: number, w: number, hgt: number, [tl, tr, br, bl]: number[]) {
  return `M${x + tl} ${y}H${x + w - tr}${tr ? `A${tr} ${tr} 0 0 1 ${x + w} ${y + tr}` : ""}V${y + hgt - br}${br ? `A${br} ${br} 0 0 1 ${x + w - br} ${y + hgt}` : ""}H${x + bl}${bl ? `A${bl} ${bl} 0 0 1 ${x} ${y + hgt - bl}` : ""}V${y + tl}${tl ? `A${tl} ${tl} 0 0 1 ${x + tl} ${y}` : ""}Z`;
}

/** A drawer rectangle's side lies on a divider's face within this, mm. */
const TOUCH = 0.05;

/**
 * The outline of a drawer rectangle (a compartment, or a printed piece of them) on `tile`, plan px:
 * each side on the centreline of the wall the plan draws there, a divider's (`walls`: the dividers
 * drawn as lines) or else the tile's own (`tilePiece`), rounded where the tile's wall is; so a
 * `stroke`-wide line along it lies exactly over those walls (#139). Null when it misses the tile.
 */
export function wallOutline(
  rect: Rect,
  tile: Tile,
  walls: (Rect & { axis: Axis })[],
  X: (x: number) => number,
  Y: (y: number) => number,
  opts: { radius: number; stroke: number },
): string | null {
  const { region: g, dx, dy, outer: o } = tile;
  const x0 = Math.max(rect.x, g.x0);
  const x1 = Math.min(rect.x + rect.w, g.x1);
  const y0 = Math.max(rect.y, g.y0);
  const y1 = Math.min(rect.y + rect.d, g.y1);
  if (x1 - x0 < 1e-6 || y1 - y0 < 1e-6) return null;
  const h = opts.stroke / 2;
  const { drawn } = tilePiece(tile, [], X, Y, opts);
  const along = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > TOUCH;
  /** The centreline of the divider whose face `face` (its low or high side) is at `at`, mm; null for none. */
  const divider = (axis: Axis, at: number, face: "lo" | "hi") => {
    const v = walls.find((v) => {
      if (v.axis !== axis) return false;
      const [lo, size] = axis === "x" ? [v.x, v.w] : [v.y, v.d];
      const on = face === "lo" ? lo : lo + size;
      return Math.abs(on - at) < TOUCH && (axis === "x" ? along(v.y, v.y + v.d, y0, y1) : along(v.x, v.x + v.w, x0, x1));
    });
    return v ? (axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2) : null;
  };
  const left = divider("x", x0, "hi");
  const right = divider("x", x1, "lo");
  const front = divider("y", y0, "hi");
  const back = divider("y", y1, "lo");
  const l = left === null ? drawn.l + h : X(left + dx);
  const r = right === null ? drawn.r - h : X(right + dx);
  const b = front === null ? drawn.b - h : Y(front + dy);
  const t = back === null ? drawn.t + h : Y(back + dy);
  // Rounded only at the insert's own corners, on the tile's wall both ways, as `wallPath` rounds them.
  const rad = Math.max(opts.radius - h, 0);
  const wallAt = { left: left === null && o.left, right: right === null && o.right, front: front === null && o.front, back: back === null && o.back };
  const radii = [wallAt.left && wallAt.back, wallAt.right && wallAt.back, wallAt.right && wallAt.front, wallAt.left && wallAt.front].map((c) => (c ? rad : 0));
  return roundRect(l, t, r - l, b - t, radii);
}

/** `wallOutline` on each tile the rectangle reaches. */
export function wallOutlines(
  rect: Rect,
  tiles: Tile[],
  walls: (Rect & { axis: Axis })[],
  X: (x: number) => number,
  Y: (y: number) => number,
  opts: { radius: number; stroke: number },
): string[] {
  return tiles.map((t) => wallOutline(rect, t, walls, X, Y, opts)).filter((d): d is string => d !== null);
}

/** A px value for a path, to 0.001. */
const num = (v: number) => String(Math.round(v * 1000) / 1000);
const same = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;

/** [from, to] minus the open spans, in the direction from → to. */
function keep(from: number, to: number, open: Span[]): Span[] {
  let parts: Span[] = [[Math.min(from, to), Math.max(from, to)]];
  for (const [a, b] of open) {
    parts = parts.flatMap(([p, q]): Span[] => {
      if (b <= p || a >= q) return [[p, q]];
      const out: Span[] = [];
      if (a > p) out.push([p, a]);
      if (b < q) out.push([b, q]);
      return out;
    });
  }
  return from <= to ? parts : parts.reverse().map(([p, q]): Span => [q, p]);
}

/**
 * The drawer's own walls on a tile, px: a line on the wall's centre along each
 * of its outer sides (`outer`), never along a seam; corners square.
 */
export function outerWallLines(drawn: Box, o: ExplodedTile["outer"], stroke: number): { x1: number; y1: number; x2: number; y2: number }[] {
  const h = stroke / 2;
  const [l, t, r, b] = [drawn.l + h, drawn.t + h, drawn.r - h, drawn.b - h];
  const out: { x1: number; y1: number; x2: number; y2: number }[] = [];
  if (o.back) out.push({ x1: l, y1: t, x2: r, y2: t });
  if (o.right) out.push({ x1: r, y1: t, x2: r, y2: b });
  if (o.front) out.push({ x1: l, y1: b, x2: r, y2: b });
  if (o.left) out.push({ x1: l, y1: t, x2: l, y2: b });
  return out;
}

/**
 * The wall's centreline, `stroke` wide just inside `drawn`, clockwise;
 * rounded at the insert's own corners, left out along the open spans.
 */
function wallPath(drawn: Box, o: ExplodedTile["outer"], radius: number, stroke: number, open: Record<keyof ExplodedTile["outer"], Span[]>): string {
  const h = stroke / 2;
  const l = drawn.l + h;
  const t = drawn.t + h;
  const r = drawn.r - h;
  const b = drawn.b - h;
  const rad = Math.max(radius - h, 0);
  const [tl, tr, br, bl] = [o.left && o.back, o.right && o.back, o.right && o.front, o.left && o.front].map((c) => (c ? rad : 0));
  const segs: { from: Pt; to: Pt; d: string }[] = [];
  const line = (from: Pt, to: Pt) => segs.push({ from, to, d: `L${num(to[0])} ${num(to[1])}` });
  const arc = (q: number, from: Pt, to: Pt) => q && segs.push({ from, to, d: `A${num(q)} ${num(q)} 0 0 1 ${num(to[0])} ${num(to[1])}` });
  const side = (from: number, to: number, spans: Span[], pt: (v: number) => Pt) => {
    for (const [p, q] of keep(from, to, spans)) line(pt(p), pt(q));
  };
  side(l + tl, r - tr, open.back, (x) => [x, t]);
  arc(tr, [r - tr, t], [r, t + tr]);
  side(t + tr, b - br, open.right, (y) => [r, y]);
  arc(br, [r, b - br], [r - br, b]);
  side(r - br, l + bl, open.front, (x) => [x, b]);
  arc(bl, [l + bl, b], [l, b - bl]);
  side(b - bl, t + tl, open.left, (y) => [l, y]);
  arc(tl, [l, t + tl], [l + tl, t]);

  // Closed all round, or start just after an opening so every corner joins.
  const breakAt = segs.findIndex((s, i) => !same(segs[(i + segs.length - 1) % segs.length].to, s.from));
  const order = breakAt < 0 ? segs : [...segs.slice(breakAt), ...segs.slice(0, breakAt)];
  let d = "";
  order.forEach((s, i) => {
    if (i === 0 || !same(order[i - 1].to, s.from)) d += `M${num(s.from[0])} ${num(s.from[1])}`;
    d += s.d;
  });
  return breakAt < 0 ? `${d}Z` : d;
}

/** How far a forced seam's end tick runs across the gap, px: the gap and half a wall on each side. */
const TICK_PX = 8;

/**
 * Short dark ticks across the gap at each end of a forced floor seam, on the
 * centreline of the wall each end meets (the outer wall, or a tile's wall
 * just past another seam's gap). None where it ends on another of `forced`:
 * that seam has no wall to continue.
 */
export function forcedTicks(
  f: ForcedSeam,
  size: { w: number; d: number },
  X: (x: number) => number,
  Y: (y: number) => number,
  stroke: number,
  forced: ForcedSeam[],
): { x1: number; y1: number; x2: number; y2: number }[] {
  const vertical = f.axis === "x";
  const along = (v: number) => (vertical ? Y(v) : X(v));
  const end = vertical ? size.d : size.w;
  const c = vertical ? X(f.position) : Y(f.position);
  const [s0, s1] = f.span;
  const p0 = along(s0);
  const p1 = along(s1);
  const dir = Math.sign(p1 - p0);
  /** From an end to its wall's centreline, px. */
  const inset = (s: number) => (s < ON_EDGE || s > end - ON_EDGE ? 0 : SEAM_GAP_PX / 2) + stroke / 2;
  const open = (s: number) => forced.some((g) => g.axis !== f.axis && Math.abs(g.position - s) < ON_EDGE && g.span[0] - ON_EDGE < f.position && f.position < g.span[1] + ON_EDGE);
  const ends = [
    [s0, p0 + dir * inset(s0)],
    [s1, p1 - dir * inset(s1)],
  ].filter(([s]) => !open(s));
  return ends.map(([, p]) =>
    vertical ? { x1: c - TICK_PX / 2, x2: c + TICK_PX / 2, y1: p, y2: p } : { x1: p, x2: p, y1: c - TICK_PX / 2, y2: c + TICK_PX / 2 },
  );
}
