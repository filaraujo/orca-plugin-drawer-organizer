import type { ReactElement } from "react";
import { notchSpan, type Compartment, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import { cx } from "./cx.js";
import { mm } from "./format.js";
import { isShrunk, type MarkKind } from "./legend.js";
import { INK, TEAL } from "./modelface.js";
import type { ExplodedTile } from "./pieces.js";
import { notchCentre, sizeTexts } from "./floorshape.js";
import { labelHalf, labelSpot } from "./labelspot.js";
import { tagSlide } from "./tagclear.js";
import { SEAM_GAP_PX, forcedTicks, outerWallLines, roundRect, tilePiece, wallOutlines, type Box } from "./tileshape.js";
import { across, dividerEnds, dividerLine, stretchSpan } from "./planhit.js";
import type { PlanFrame, PlanInput, Selection } from "./plan.js";

export const selectedCells = (sel: Selection): readonly string[] => (sel?.kind === "cell" ? (sel.piece ?? [sel.id]) : []);

export const cellSelected = (sel: Selection, id: string) => selectedCells(sel).includes(id);

export function sizeLabelAt(
  c: Compartment,
  input: Pick<PlanInput, "forcedSeams">,
  k: number,
): { text: string; part: Rect; at: { x: number; y: number } } {
  const [tw, td] = sizeTexts([c]);
  const text = `${tw} × ${td}`;
  const part: Rect = { x: c.x, y: c.y, w: c.w, d: c.d };
  return { text, part, at: labelSpot(part, input.forcedSeams, labelHalf(text, k)) };
}

const ORANGE = "#C2410C";
export const DIV_PX = 3;
export const TILE_ID_INSET = DIV_PX + 8;
const NOTCH = "#C3C9D0";
const NOTCH_SEL = "#9CCFC9";
export const STRIP_GAP = 10;
export const STRIP_PX = 22;
const RING_GAP = 3;
const RING_PX = 2;

/** A size label's text, in the label's group. */
const LABEL = "[&_text]:text-11 [&_text]:font-semibold [&_text]:[text-anchor:middle] [&_text]:[dominant-baseline:middle]";
/** A wall's hit line, dragged across its axis. */
const WALL_HIT_X = "[stroke:transparent] [stroke-width:14] cursor-ew-resize hover:[stroke:rgba(11,122,112,.25)]";
const WALL_HIT_Y = "[stroke:transparent] [stroke-width:14] cursor-ns-resize hover:[stroke:rgba(11,122,112,.25)]";
/** A seam's hit line: inert, or a tap target that selects the seam. */
const SEAM_HIT = "[stroke:transparent] [stroke-width:14] cursor-default";
const SEAM_TAP_HIT = "[stroke:transparent] [stroke-width:14] cursor-pointer outline-none hover:[stroke:rgba(11,122,112,.25)] focus-visible:[stroke:rgba(11,122,112,.25)]";

export function gapBox(g: Rect, size: { w: number; d: number }, wall: number): Rect {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const x0 = near(g.x, wall) ? 0 : g.x - wall / 2;
  const y0 = near(g.y, wall) ? 0 : g.y - wall / 2;
  const x1 = near(g.x + g.w, size.w - wall) ? size.w : g.x + g.w + wall / 2;
  const y1 = near(g.y + g.d, size.d - wall) ? size.d : g.y + g.d + wall / 2;
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

/** A layer of the plan: SVG elements, drawn in order. */
export type Els = ReactElement[];

export const noMarks = (): Record<MarkKind, Els> => ({ seam: [], forced: [], notch: [], height: [], shrunk: [] });

type Line = { x1: number; y1: number; x2: number; y2: number };

export type PlanCtx = ReturnType<typeof planContext>;

export function planContext(input: PlanInput, frame: PlanFrame, hitPx: number, seamHitPx: number) {
  const { k, exploded: ex } = frame;
  const X = (x: number) => frame.ox + x * k;
  const Y = (y: number) => frame.oy - y * k;
  const lineParts = (vertical: boolean, at: number, a: number, b: number) =>
    ex
      .pieces(vertical ? { x: at - 0.01, y: a, w: 0.02, d: b - a } : { x: a, y: at - 0.01, w: b - a, d: 0.02 })
      .map((p) => (vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }));
  const lineAt = (vertical: boolean, at: number, a: number, b: number, dx: number, dy: number): Line =>
    vertical ? { x1: X(at + dx), x2: X(at + dx), y1: Y(a + dy), y2: Y(b + dy) } : { x1: X(a + dx), x2: X(b + dx), y1: Y(at + dy), y2: Y(at + dy) };
  const radius = Math.min(input.cornerRadius * k, 10);
  const whole = { id: "", region: { x0: 0, y0: 0, x1: input.size.w, y1: input.size.d }, outer: { left: true, right: true, front: true, back: true }, dx: 0, dy: 0 };
  const seams = input.forcedSeams;
  const tiles = (ex.tiles.length ? ex.tiles : [whole]).map((t) => ({ t, ...tilePiece(t, seams, X, Y, { radius, stroke: DIV_PX }) }));
  return { input, ex, k, X, Y, lineParts, lineAt, radius, tiles, hitPx, seamHitPx, hi: noMarks() };
}

const floorPieces = (ctx: PlanCtx, c: Rect) => ctx.ex.pieces(c);
const box = (b: Box) => ({ x: b.l, y: b.t, width: Math.max(b.r - b.l, 0), height: Math.max(b.b - b.t, 0) });
const rectOf = (ctx: PlanCtx, p: Rect & { dx: number; dy: number }) => ({ x: ctx.X(p.x + p.dx), y: ctx.Y(p.y + p.d + p.dy), width: p.w * ctx.k, height: p.d * ctx.k });

export const segmentLine = (seg: WallSegment) => (seg.axis === "x" ? seg.rect.x + seg.rect.w / 2 : seg.rect.y + seg.rect.d / 2);

export const wallOutlinesOf = (ctx: PlanCtx) => {
  const walls = ctx.input.dividers.filter((v) => !v.seam);
  return (rect: Rect) => wallOutlines(rect, ctx.tiles.map((p) => p.t), walls, ctx.X, ctx.Y, { radius: ctx.radius, stroke: DIV_PX });
};

export function groundLayer(ctx: PlanCtx): Els {
  const { X, Y, k, radius: r } = ctx;
  const radii = ({ outer: o }: Pick<ExplodedTile, "outer">) => [o.left && o.back, o.right && o.back, o.right && o.front, o.left && o.front].map((round) => (round ? r : 0));
  return ctx.tiles.map(({ t }) => {
    const g = t.region;
    return <path d={roundRect(X(g.x0 + t.dx), Y(g.y1 + t.dy), (g.x1 - g.x0) * k, (g.y1 - g.y0) * k, radii(t))} fill="#fff" data-drawer="" />;
  });
}

export function floorsLayer(ctx: PlanCtx): Els {
  const { input } = ctx;
  const out: Els = [];
  for (const [id, c] of input.raw) {
    const fill = input.colors.get(id)?.tint;
    if (!fill) continue;
    for (const p of floorPieces(ctx, c)) out.push(<rect {...rectOf(ctx, p)} fill={fill} className="pointer-events-none" data-cell-fill={id} />);
  }
  if (!input.resize?.resized.length) return out;
  out.push(
    <defs>
      <pattern id="rz-hatch" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={8} stroke={TEAL} strokeOpacity={0.28} strokeWidth={3} />
      </pattern>
    </defs>,
  );
  for (const id of input.resize.resized) {
    const c = input.raw.get(id);
    if (!c) continue;
    for (const p of floorPieces(ctx, c)) out.push(<rect {...rectOf(ctx, p)} fill="url(#rz-hatch)" className="pointer-events-none resized" />);
  }
  return out;
}

export function gapsLayer(ctx: PlanCtx): { defs: Els; areas: Els } {
  const { input, X, Y, k } = ctx;
  if (!input.gaps?.length) return { defs: [], areas: [] };
  const areas: Els = [];
  for (const g of input.gaps) {
    const r = gapBox(g, input.size, input.wall);
    areas.push(<rect x={X(r.x)} y={Y(r.y + r.d)} width={r.w * k} height={r.d * k} fill="url(#gap-hatch)" className="cursor-pointer hover:stroke-accent hover:[stroke-width:2]" data-gap={g.id} />);
    if (r.w * k > 110 && r.d * k > 30) {
      areas.push(
        <text x={X(r.x + r.w / 2)} y={Y(r.y + r.d / 2) + 4} className="text-11 font-medium fill-muted [text-anchor:middle] [paint-order:stroke] stroke-ground [stroke-width:4px] pointer-events-none">
          {`Empty · ${mm(g.w)} × ${mm(g.d)}`}
        </text>,
      );
    }
  }
  const defs = (
    <defs>
      <pattern id="gap-hatch" width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={8} height={8} fill="#F4F5F7" />
        <rect width={1.3} height={8} fill="#C3C9D1" />
      </pattern>
    </defs>
  );
  return { defs: [defs], areas };
}

export function tileIdsLayer(ctx: PlanCtx): { ids: Els; outlines: Els; boxes: Box[] } {
  const ids: Els = [];
  const outlines: Els = [];
  const boxes: Box[] = [];
  for (const t of ctx.input.tiles) {
    const p = ctx.tiles.find((x) => x.t.id === t.id);
    if (!p) continue;
    const b = p.drawn;
    ids.push(
      <text x={b.r - TILE_ID_INSET} y={b.b - TILE_ID_INSET} textAnchor="end" className="text-10 font-bold fill-ink2 pointer-events-none" data-tile-id="">
        {t.id}
      </text>,
    );
    boxes.push({ l: b.r - TILE_ID_INSET - t.id.length * 6.5, r: b.r - TILE_ID_INSET, t: b.b - TILE_ID_INSET - 9, b: b.b - TILE_ID_INSET + 2 });
    if (!t.fits) outlines.push(<rect {...box({ l: b.l + 1.5, t: b.t + 1.5, r: b.r - 1.5, b: b.b - 1.5 })} fill="none" stroke={ORANGE} strokeWidth={3} className="pointer-events-none" />);
  }
  return { ids, outlines, boxes };
}

export function cellHitsLayer(ctx: PlanCtx): Els {
  const { input } = ctx;
  return [...input.raw].flatMap(([id, c]) => {
    const sel = cellSelected(input.selection, id);
    return floorPieces(ctx, c).map((p) => (
      <rect
        className={sel ? "cursor-pointer fill-[rgba(11,122,112,.14)]" : "cursor-pointer fill-transparent hover:fill-[rgba(11,122,112,.07)]"}
        {...rectOf(ctx, p)}
        data-cell={id}
        data-selected={sel ? "" : undefined}
      />
    ));
  });
}

export function previewLines(ctx: PlanCtx): Els {
  if (!ctx.input.preview) return [];
  const { cell: c, axis, centres } = ctx.input.preview;
  const vertical = axis === "x";
  return centres.flatMap((at) =>
    ctx.lineParts(vertical, at, ...across(c, vertical)).map((p) => <line {...ctx.lineAt(vertical, at, p.a, p.b, p.dx, p.dy)} stroke={TEAL} strokeWidth={2} strokeDasharray="6 4" className="pointer-events-none" />),
  );
}

export type SizeLabel = { c: Compartment; sel: boolean; text: string; cx: number; cy: number; fits: boolean };

export function sizeLabels(ctx: PlanCtx): SizeLabel[] {
  const { input, k } = ctx;
  return input.compartments.map((c) => {
    const sel = cellSelected(input.selection, c.id);
    const { text, part: m, at } = sizeLabelAt(c, input, k);
    const [dx, dy] = ctx.ex.offsetAt(at.x, at.y);
    const fits = m.w * k > text.length * 6.6 + 8 && m.d * k > 18;
    return { c, sel, text, cx: ctx.X(at.x + dx), cy: ctx.Y(at.y + dy), fits };
  });
}

export const tagRoom = (labels: readonly SizeLabel[], tileIds: readonly Box[]): Box[] => [
  ...labels.filter((q) => q.fits || q.sel).map(({ text, cx, cy }) => ({ l: cx - (text.length * 6.6) / 2, r: cx + (text.length * 6.6) / 2, t: cy - 7, b: cy + 10 })),
  ...tileIds,
];

export function labelsLayer(ctx: PlanCtx, labels: readonly SizeLabel[]): Els {
  const els: Els = [];
  for (const { c, sel, text, cx: x, cy: y, fits } of labels) {
    const raw = ctx.input.raw.get(c.id);
    const cls = cx(
      LABEL,
      fits || sel ? "[opacity:var(--lbl,1)]" : "opacity-0",
      sel ? "[&_text]:fill-accent-ink" : "[&_text]:fill-ink2",
      isShrunk(c, raw) ? "pointer-events-auto" : "pointer-events-none",
    );
    const label = (
      <text x={x} y={y}>
        {text}
      </text>
    );
    if (!isShrunk(c, raw)) {
      els.push(
        <g className={cls} data-cell={c.id}>
          {label}
        </g>,
      );
      continue;
    }
    const tw = text.length * 6.1;
    const underline = <line x1={x - tw / 2} x2={x + tw / 2} y1={y + 8} y2={y + 8} className="stroke-ink2 [stroke-width:1.5] [stroke-dasharray:1.5_2]" />;
    els.push(
      <g className={cls} data-cell={c.id}>
        {label}
        {underline}
        <title>{`${mm(raw!.w)} × ${mm(raw!.d)} before the seam wall`}</title>
      </g>,
    );
    ctx.hi.shrunk.push(
      <g className={cx(LABEL, "[opacity:var(--lbl,1)] pointer-events-none [&_text]:fill-ink2")}>
        {label}
        {underline}
      </g>,
    );
  }
  return els;
}

type DividerGeom = ReturnType<typeof dividerGeom>;

function dividerGeom(ctx: PlanCtx, v: GeneratedDivider) {
  const { input } = ctx;
  const picked = input.selection?.kind === "divider" ? input.selection : null;
  const sel = picked?.id === v.id;
  const vertical = v.axis === "x";
  const c = dividerLine(v);
  const [a, b] = dividerEnds(v);
  const withLine = (p: { a: number; b: number; dx: number; dy: number }) => ({ ...p, l: ctx.lineAt(vertical, c, p.a, p.b, p.dx, p.dy) });
  const spans: [number, number][] = [[a, b]];
  const parts = ctx.lineParts(vertical, c, a, b).map(withLine);
  return { v, picked, sel, vertical, c, a, b, withLine, spans, parts };
}

const wallPx = (vertical: boolean, side: -1 | 1) => (vertical ? side : -side) * (SEAM_GAP_PX / 2 + DIV_PX / 2);
const nudge = <L extends Line>(l: L, vertical: boolean, px: number): L => (vertical ? { ...l, x1: l.x1 + px, x2: l.x2 + px } : { ...l, y1: l.y1 + px, y2: l.y2 + px });

function dividerWalls(g: DividerGeom): Els {
  const { v, sel } = g;
  return v.seam ? [] : g.parts.map(({ l }) => <line {...l} stroke={sel ? TEAL : INK} strokeWidth={DIV_PX} />);
}

function dividerHits(ctx: PlanCtx, g: DividerGeom): Els {
  const { v, vertical, c } = g;
  const out: Els = [];
  const taps = v.seam ? ctx.input.seamTaps?.get(v.id) : undefined;
  const whole = taps?.find((x) => !x.stretch);
  const seamHit = (l: Line, tap?: { label: string; stretch?: readonly string[] }) => (
    <line
      {...l}
      className={tap ? SEAM_TAP_HIT : SEAM_HIT}
      data-tap={tap ? "" : undefined}
      data-div={v.id}
      data-seam={v.seamMode === "on" ? "on" : "auto"}
      {...(tap ? { tabIndex: 0, role: "button", "aria-label": tap.label } : {})}
      {...(tap?.stretch ? { "data-stretch": tap.stretch.join(" ") } : {})}
      style={{ strokeWidth: `${tap ? ctx.seamHitPx : ctx.hitPx}px` }}
    />
  );
  const onSeam = v.seam ? g.parts : [];
  for (const line of onSeam) {
    out.push(seamHit(line.l, whole && { label: whole.label }));
    for (const tap of taps?.filter((x) => x.stretch) ?? []) {
      const span = stretchSpan(ctx.input.segments, v.id, tap.stretch!);
      if (!span) continue;
      const [from, to] = [Math.max(span[0], line.a), Math.min(span[1], line.b)];
      if (to > from) out.push(seamHit(ctx.lineAt(vertical, c, from, to, line.dx, line.dy), tap));
    }
  }
  for (const { l } of v.seam ? [] : g.parts) out.push(<line {...l} className={v.axis === "x" ? WALL_HIT_X : WALL_HIT_Y} data-axis={v.axis} data-div={v.id} style={{ strokeWidth: `${ctx.hitPx}px` }} />);
  return out;
}

function dividerSelection(ctx: PlanCtx, g: DividerGeom): Els {
  const { input } = ctx;
  const { v, picked, sel, vertical, c, a, b } = g;
  const out: Els = [];
  if (input.resize?.moving.some((m) => m.id === v.id)) {
    for (const { l } of g.parts) out.push(<line {...l} stroke={TEAL} strokeWidth={DIV_PX} className="pointer-events-none moving" />);
  }
  if (!sel) return out;
  const stretchKeys = picked?.id === v.id && v.seam ? picked.stretch : undefined;
  const stretch = stretchKeys && stretchSpan(input.segments, v.id, stretchKeys);
  if (stretchKeys && !stretch) return out;
  const wallParts = (side: -1 | 1, sp: readonly [number, number][] = g.spans) =>
    sp
      .flatMap(([p, q]) => ctx.ex.pieces(vertical ? { x: side < 0 ? c - 0.01 : c, y: p, w: 0.01, d: q - p } : { x: p, y: side < 0 ? c - 0.01 : c, w: q - p, d: 0.01 }))
      .map((p) => g.withLine(vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }))
      .map((p) => ({ ...p, l: nudge(p.l, vertical, wallPx(vertical, side)) }));
  const lines = !v.seam ? [g.parts] : [wallParts(-1, stretch && [stretch]), wallParts(1, stretch && [stretch])];
  for (const ps of lines) {
    for (const { l } of ps) out.push(<line {...l} stroke={TEAL} strokeWidth={v.seam ? DIV_PX : DIV_PX + 2} className="pointer-events-none" data-sel-anchor={v.seam ? undefined : ""} />);
  }
  if (v.seam) {
    const m = stretch ? (stretch[0] + stretch[1]) / 2 : (a + b) / 2;
    const [dx, dy] = ctx.ex.offsetAt(vertical ? c : m, vertical ? m : c);
    out.push(
      <rect
        x={ctx.X((vertical ? c : m) + dx)}
        y={ctx.Y((vertical ? m : c) + dy)}
        width={0.01}
        height={0.01}
        fill="none"
        className="pointer-events-none outline-none"
        tabIndex={-1}
        data-sel-anchor=""
        data-seam-anchor={v.id}
      />,
    );
  }
  return out;
}

const marksOf = (g: DividerGeom) => {
  const { v, a, b } = g;
  return [{ at: notchCentre(v), from: a, to: b, height: v.height === undefined ? undefined : v.effectiveHeight }];
};

function alongPx(ctx: PlanCtx, g: DividerGeom, along: number, side = 0) {
  const { vertical } = g;
  const cc = g.c;
  const [x, y] = vertical ? [cc + side * 0.005, along] : [along, cc + side * 0.005];
  const [dx, dy] = ctx.ex.offsetAt(x, y);
  return vertical ? { x: ctx.X(cc + dx), y: ctx.Y(along + dy) } : { x: ctx.X(along + dx), y: ctx.Y(cc + dy) };
}

function dividerNotches(ctx: PlanCtx, g: DividerGeom): Els {
  const out: Els = [];
  for (const mark of g.v.notches) {
    const n = notchSpan(mark.notch) * ctx.k;
    for (const side of g.v.seam ? ([-1, 1] as const) : ([0] as const)) {
      const m = alongPx(ctx, g, mark.along, side);
      const off = side ? wallPx(g.vertical, side) : 0;
      const r = g.vertical ? { x: m.x + off - DIV_PX / 2, y: m.y - n / 2, width: DIV_PX, height: n } : { x: m.x - n / 2, y: m.y + off - DIV_PX / 2, width: n, height: DIV_PX };
      out.push(<rect {...r} fill={g.sel ? NOTCH_SEL : NOTCH} className="pointer-events-none" />);
      const ring = { x: r.x - RING_GAP, y: r.y - RING_GAP, width: r.width + 2 * RING_GAP, height: r.height + 2 * RING_GAP };
      ctx.hi.notch.push(<rect {...r} fill={TEAL} />, <rect {...ring} rx={RING_GAP} fill="none" stroke={TEAL} strokeWidth={RING_PX} />);
    }
  }
  return out;
}

function dividerHeights(ctx: PlanCtx, g: DividerGeom, taken: Box[]): Els {
  const { vertical } = g;
  const out: Els = [];
  for (const mark of marksOf(g)) {
    if (mark.height === undefined) continue;
    const m = alongPx(ctx, g, mark.at);
    const tw = 7 + mm(mark.height).length * 6.8;
    const box: Box = vertical ? { l: m.x + DIV_PX / 2 + 4.5, r: m.x + DIV_PX / 2 + 4.5 + tw, t: m.y - 7, b: m.y + 7 } : { l: m.x - tw / 2, r: m.x + tw / 2, t: m.y - 18, b: m.y - 4 };
    const ends = [alongPx(ctx, g, mark.from), alongPx(ctx, g, mark.to)].map((p) => (vertical ? p.y : p.x));
    const slide = tagSlide(box, vertical ? "y" : "x", [ends[0], ends[1]], taken);
    taken.push(vertical ? { ...box, t: box.t + slide, b: box.b + slide } : { ...box, l: box.l + slide, r: box.r + slide });
    const pos = vertical ? { x: m.x + DIV_PX / 2 + 4.5, y: m.y + slide, textAnchor: "start" as const } : { x: m.x + slide, y: m.y - 11, textAnchor: "middle" as const };
    const tag = (
      <text {...pos} className="[dominant-baseline:central] pointer-events-none">
        <tspan className="text-10 font-semibold fill-muted3">H</tspan>
        <tspan className="text-11 font-bold fill-ink">{mm(mark.height)}</tspan>
      </text>
    );
    out.push(tag);
    ctx.hi.height.push(tag);
  }
  return out;
}

export function dividersLayer(ctx: PlanCtx, taken: Box[]) {
  const walls: Els = [];
  const overlays: Els = [];
  const tags: Els = [];
  const hits: Els = [];
  for (const v of ctx.input.dividers) {
    const g = dividerGeom(ctx, v);
    walls.push(...dividerWalls(g));
    hits.push(...dividerHits(ctx, g));
    overlays.push(...dividerSelection(ctx, g), ...dividerNotches(ctx, g));
    tags.push(...dividerHeights(ctx, g, taken));
  }
  return { walls, overlays, tags, hits };
}

export function pieceWallsLayer(ctx: PlanCtx): { overlays: Els; hits: Els } {
  const overlays: Els = [];
  const hits: Els = [];
  (ctx.input.pieceWalls ?? []).forEach((pw, i) => {
    const vertical = pw.axis === "x";
    for (const q of ctx.lineParts(vertical, pw.probe, pw.a, pw.b)) {
      const l = ctx.lineAt(vertical, pw.line, q.a, q.b, q.dx, q.dy);
      const mx = (l.x1 + l.x2) / 2;
      const my = (l.y1 + l.y2) / 2;
      const [gw, gh] = vertical ? [8, 26] : [26, 8];
      if (pw.on) overlays.push(<line {...l} stroke={TEAL} strokeWidth={DIV_PX} className="pointer-events-none moving" />);
      hits.push(<rect x={mx - gw / 2} y={my - gh / 2} width={gw} height={gh} rx={4} className={`handle piece-grip${pw.on ? " on" : ""}`} />);
      hits.push(<line {...l} className={cx(pw.axis === "x" ? WALL_HIT_X : WALL_HIT_Y, "piece-hit")} data-axis={pw.axis} data-piece-wall={String(i)} style={{ strokeWidth: `${ctx.hitPx}px` }} />);
    }
  });
  return { overlays, hits };
}

export function seamsLayer(ctx: PlanCtx): { under: Els; drawerHits: Els } {
  const under: Els = [];
  for (const p of ctx.tiles) {
    for (const g of p.strips) {
      under.push(<rect {...box(g)} fill="#fff" className="pointer-events-none" />);
      ctx.hi.seam.push(<rect {...box(g)} fill={TEAL} />);
    }
  }
  for (const p of ctx.tiles) under.push(<path d={p.wall} fill="none" stroke={INK} strokeWidth={DIV_PX} className="pointer-events-none" />);
  const drawerHits = ctx.tiles.flatMap((p) => outerWallLines(p.drawn, p.t.outer, DIV_PX).map((l) => <line {...l} className="fill-none [stroke:transparent] [stroke-width:6] [pointer-events:stroke] cursor-default" data-drawer-wall="" />));
  return { under, drawerHits };
}

export function floorSeamsLayer(ctx: PlanCtx): { overlays: Els; hits: Els; ticks: Els } {
  const { input, lineParts, lineAt } = ctx;
  const overlays: Els = [];
  const hits: Els = [];
  const ticks: Els = [];
  input.forcedSeams.forEach((f, i) => {
    const vertical = f.axis === "x";
    const on = input.selection?.kind === "forced" && input.selection.id === String(i);
    for (const q of lineParts(vertical, f.position, ...f.span)) {
      const l = lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy);
      ctx.hi.forced.push(<line {...l} stroke={TEAL} strokeWidth={SEAM_GAP_PX} />);
      overlays.push(<line {...l} stroke={on ? TEAL : INK} strokeWidth={on ? DIV_PX : 1.6} strokeDasharray="7 5" className="pointer-events-none floor-seam" data-sel-anchor={on ? "" : undefined} />);
      hits.push(<line {...l} className={SEAM_HIT} data-forced={String(i)} style={{ strokeWidth: `${ctx.hitPx}px` }} />);
    }
  });
  if (!ctx.ex.split) {
    for (const f of input.forcedSeams) {
      for (const l of forcedTicks(f, input.size, ctx.X, ctx.Y, DIV_PX, input.forcedSeams)) {
        ticks.push(<line {...l} stroke={INK} strokeWidth={DIV_PX} className="pointer-events-none" />);
        ctx.hi.forced.push(<line {...l} stroke={TEAL} strokeWidth={DIV_PX} />);
      }
    }
  }
  return { overlays, hits, ticks };
}

export function selectionOutline(ctx: PlanCtx, outlinesOf: (rect: Rect) => string[]): Els {
  const { input } = ctx;
  if (input.selection?.kind !== "cell") return [];
  const ids = selectedCells(input.selection);
  const cells = ids.map((id) => input.raw.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
  if (!cells.length) return [];
  const x0 = Math.min(...cells.map((c) => c.x));
  const y0 = Math.min(...cells.map((c) => c.y));
  const rect = { x: x0, y: y0, w: Math.max(...cells.map((c) => c.x + c.w)) - x0, d: Math.max(...cells.map((c) => c.y + c.d)) - y0 };
  return outlinesOf(rect).map((d) => <path d={d} fill="none" stroke={TEAL} strokeWidth={DIV_PX} className="pointer-events-none sel-outline" data-sel-anchor="" />);
}

export function gapSelection(ctx: PlanCtx): Els {
  const { input, X, Y, k } = ctx;
  const sel = input.selection;
  const g = sel?.kind === "gap" ? input.gaps?.find((x) => x.id === sel.id) : undefined;
  if (!g) return [];
  const r = gapBox(g, input.size, input.wall);
  const inset = 3;
  return [
    <rect
      x={X(r.x) + inset}
      y={Y(r.y + r.d) + inset}
      width={Math.max(r.w * k - 2 * inset, 0)}
      height={Math.max(r.d * k - 2 * inset, 0)}
      rx={4}
      fill="rgba(11,122,112,.07)"
      stroke={TEAL}
      strokeWidth={2.5}
      strokeDasharray="6 4"
      className="pointer-events-none"
      data-sel-anchor=""
    />,
  ];
}

export function rulers(ctx: PlanCtx): Els {
  const { w, d } = ctx.input.size;
  const b = ctx.ex.bounds;
  const L = ctx.X(b.x0);
  const R = ctx.X(b.x1);
  const F = ctx.Y(b.y0);
  const B = ctx.Y(b.y1);
  const near = STRIP_GAP;
  const far = STRIP_GAP + STRIP_PX;
  const mid = (near + far) / 2;
  const left = L - mid;
  return [
    <rect x={L} y={F + near} width={R - L} height={STRIP_PX} className="fill-ruler pointer-events-none" />,
    <rect x={L - far} y={B} width={STRIP_PX} height={F - B} className="fill-ruler pointer-events-none" />,
    <rect x={L - far} y={F + near} width={STRIP_PX} height={STRIP_PX} className="fill-line pointer-events-none" />,
    <text x={L + 10} y={F + mid} className="text-11 font-bold fill-ink tracking-[.06em] [dominant-baseline:central] pointer-events-none">
      FRONT
    </text>,
    <text x={R - 10} y={F + mid} className="text-11 font-semibold fill-muted2 [dominant-baseline:central] pointer-events-none" textAnchor="end">
      {`${mm(w)} mm`}
    </text>,
    <text x={left} y={(B + F) / 2} className="text-11 font-semibold fill-muted2 [dominant-baseline:central] pointer-events-none" textAnchor="middle" transform={`rotate(-90 ${left} ${(B + F) / 2})`}>
      {`${mm(d)} mm`}
    </text>,
  ];
}
