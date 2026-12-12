// The plan's layers (#274): what plan.ts draws, one builder per layer, each
// reading one context (the input, the tiles apart, mm → px) and handing back
// its elements. plan.ts stacks them and owns the state and the pointer; no
// builder listens to anything: a hit line says what it is in its data
// attributes (`data-div`, `data-piece-wall`, `data-stretch`, `data-forced`).
import { segmentKey, type Compartment, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import { s } from "./dom.js";
import { mm } from "./format.js";
import { isShrunk, type MarkKind } from "./legend.js";
import { INK, TEAL } from "./modelface.js";
import type { ExplodedTile } from "./pieces.js";
import { floorRects, mainPart, notchAxes, notchCentre, outlineEdges, outlinedByFloor, fillGaps, pieceGap, sizeTexts, wallPieces, type WallPiece } from "./floorshape.js";
import { labelHalf, labelSpot } from "./labelspot.js";
import { tagSlide } from "./tagclear.js";
import { SEAM_GAP_PX, forcedTicks, outerWallLines, roundRect, tilePiece, wallOutlines, type Box } from "./tileshape.js";
import { across, dividerEnds, dividerLine, seamSpans, stretchSpan } from "./planhit.js";
import type { PlanFrame, PlanInput, Selection } from "./plan.js";

/** The compartments a selection holds: a piece's, or the one. */
export const selectedCells = (sel: Selection): readonly string[] => (sel?.kind === "cell" ? (sel.piece ?? [sel.id]) : []);

/** Whether a compartment is selected: itself, or in the selected piece. */
export const cellSelected = (sel: Selection, id: string) => selectedCells(sel).includes(id);

/**
 * A compartment's size label (#244): its text, the floor part it labels (the largest) and its centre
 * there, mm, at `k` px per mm, clear of the dashed floor seams through it. The plan draws it here; the
 * scenario check (test/scenarios.test.ts) places it the same way.
 */
export function sizeLabelAt(
  c: Compartment,
  input: Pick<PlanInput, "segments" | "merged" | "forcedSeams" | "floorSeams">,
  k: number,
): { text: string; part: Rect; at: { x: number; y: number } } {
  // A notched compartment (#152): a range along the axis a moved segment notches, in its largest part.
  const [tw, td] = sizeTexts(floorRects(c), notchAxes(input.segments, c.id, input.merged));
  const text = `${tw} × ${td}`;
  const part = mainPart(c);
  return { text, part, at: labelSpot(part, [...input.forcedSeams, ...(input.floorSeams ?? [])], labelHalf(text, k)) };
}

const ORANGE = "#C2410C";
/** Dividers and walls, px. */
export const DIV_PX = 3;
/** Tile ids: end and baseline this far in from the tile's right and front edges, px (the 3D model's ids match). */
export const TILE_ID_INSET = DIV_PX + 8;
/** Finger notch section of a divider; on a selected divider. */
const NOTCH = "#C3C9D0";
const NOTCH_SEL = "#9CCFC9";
/** A notched compartment's selection outline: this far inside its walls' centre, mm, so a line on a seam stays on its own tile. */
const OUTLINE_IN = 0.02;
/** Selected divider's end handles, px. */
const HANDLE_PX = 8;
/** Ruler strips (plan front and left edges; the model's height in 3D): gap from the edge and thickness, px. */
export const STRIP_GAP = 10;
export const STRIP_PX = 22;
/** Ring around a highlighted finger notch: gap from the notch, px. */
const RING_GAP = 3;
/** Its stroke width, px. */
const RING_PX = 2;

/**
 * A gap's area on the plan (#202): its floor out to the seams' lines round it,
 * and to the drawer's edge where it meets the drawer's wall.
 */
export function gapBox(g: Rect, size: { w: number; d: number }, wall: number): Rect {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const x0 = near(g.x, wall) ? 0 : g.x - wall / 2;
  const y0 = near(g.y, wall) ? 0 : g.y - wall / 2;
  const x1 = near(g.x + g.w, size.w - wall) ? size.w : g.x + g.w + wall / 2;
  const y1 = near(g.y + g.d, size.d - wall) ? size.d : g.y + g.d + wall / 2;
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

/** No highlight copies yet, for every kind. */
export const noMarks = (): Record<MarkKind, SVGElement[]> => ({ seam: [], forced: [], notch: [], height: [], shrunk: [] });

type Line = { x1: number; y1: number; x2: number; y2: number };

/** What every layer reads: the input, the tiles (apart or not), mm → plan px, and the legend's highlight copies it fills. */
export type PlanCtx = ReturnType<typeof planContext>;

/** The context of one draw. `hitPx`, `seamHitPx`: a wall's and a tappable seam's hit zones, px. */
export function planContext(input: PlanInput, frame: PlanFrame, hitPx: number, seamHitPx: number) {
  const { k, exploded: ex } = frame;
  const X = (x: number) => frame.ox + x * k;
  const Y = (y: number) => frame.oy - y * k;
  /** A line's parts, one per tile it crosses, each with its tile's shift. */
  const lineParts = (vertical: boolean, at: number, a: number, b: number) =>
    ex
      .pieces(vertical ? { x: at - 0.01, y: a, w: 0.02, d: b - a } : { x: a, y: at - 0.01, w: b - a, d: 0.02 })
      .map((p) => (vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }));
  const lineAt = (vertical: boolean, at: number, a: number, b: number, dx: number, dy: number): Line =>
    vertical ? { x1: X(at + dx), x2: X(at + dx), y1: Y(a + dy), y2: Y(b + dy) } : { x1: X(a + dx), x2: X(b + dx), y1: Y(at + dy), y2: Y(at + dy) };
  const radius = Math.min(input.cornerRadius * k, 10);
  const whole = { id: "", region: { x0: 0, y0: 0, x1: input.size.w, y1: input.size.d }, outer: { left: true, right: true, front: true, back: true }, dx: 0, dy: 0 };
  const seams = [...input.forcedSeams, ...(input.floorSeams ?? [])];
  // Every tile its own piece, assembled or apart: pulled in by half the seam gap on each cut edge.
  const tiles = (ex.tiles.length ? ex.tiles : [whole]).map((t) => ({ t, ...tilePiece(t, seams, X, Y, { radius, stroke: DIV_PX }) }));
  /** Each divider's wall pieces, worked out once a draw. */
  const pieceMemo = new Map<GeneratedDivider, WallPiece[]>();
  const piecesOf = (v: GeneratedDivider) => pieceMemo.get(v) ?? pieceMemo.set(v, wallPieces(v)).get(v)!;
  return { input, ex, k, X, Y, lineParts, lineAt, radius, tiles, piecesOf, hitPx, seamHitPx, hi: noMarks() };
}

/** A compartment's floor, notched or not, cut per tile. */
const floorPieces = (ctx: PlanCtx, c: Rect & { parts?: Rect[] }) => (c.parts ?? [c]).flatMap((r) => ctx.ex.pieces(r));
const box = (b: Box) => ({ x: b.l, y: b.t, width: Math.max(b.r - b.l, 0), height: Math.max(b.b - b.t, 0) });
const rectOf = (ctx: PlanCtx, p: Rect & { dx: number; dy: number }) => ({ x: ctx.X(p.x + p.dx), y: ctx.Y(p.y + p.d + p.dy), width: p.w * ctx.k, height: p.d * ctx.k });

/**
 * A stepped wall (#151), its pieces `t` thick, as lines on their centres: a
 * segment band runs along the wall, a jog (wider than the wall) across it at
 * its middle, and the bands reach into the jogs beside them so the line is
 * unbroken. Apart, a band is cut per tile it crosses (as `lineParts`), each
 * part with its tile; a jog moves with the tile under its middle. `a`, `b`: a
 * line's extent along the wall, mm.
 */
function steppedLines(ctx: PlanCtx, pieces: readonly Rect[], vertical: boolean, t: number, line?: number) {
  const runs = pieces.map((r) => {
    const across: [number, number] = vertical ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
    const along: [number, number] = vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w];
    return { r, across, along, jog: across[1] - across[0] > t + 1e-6 };
  });
  return runs.flatMap((p, i) => {
    const mid = (p.along[0] + p.along[1]) / 2;
    if (p.jog) {
      const [dx, dy] = ctx.ex.offsetAt(p.r.x + p.r.w / 2, p.r.y + p.r.d / 2);
      return [{ a: mid, b: mid, off: true, l: ctx.lineAt(!vertical, mid, p.across[0] + t / 2, p.across[1] - t / 2, dx, dy) }];
    }
    const midOf = (q: (typeof runs)[number] | undefined) => (q?.jog ? (q.along[0] + q.along[1]) / 2 : undefined);
    const at = (p.across[0] + p.across[1]) / 2;
    const off = line !== undefined && Math.abs(at - line) > 1e-6;
    return ctx.lineParts(vertical, at, midOf(runs[i - 1]) ?? p.along[0], midOf(runs[i + 1]) ?? p.along[1]).map((q) => ({ a: q.a, b: q.b, off, l: ctx.lineAt(vertical, at, q.a, q.b, q.dx, q.dy) }));
  });
}

/** Where a wall segment stands across its divider, mm. */
export const segmentLine = (seg: WallSegment) => (seg.axis === "x" ? seg.rect.x + seg.rect.w / 2 : seg.rect.y + seg.rect.d / 2);

/** A wall segment's centreline, one line per tile it crosses. */
const segmentLines = (ctx: PlanCtx, seg: WallSegment) => {
  const vertical = seg.axis === "x";
  const c = segmentLine(seg);
  return ctx.lineParts(vertical, c, seg.from, seg.to).map((p) => ctx.lineAt(vertical, c, p.a, p.b, p.dx, p.dy));
};

/**
 * A notched compartment's or piece's outline on the walls round it (#152), step by
 * step: its floor's region (the walls inside a piece filled), teal lines per tile.
 */
export const regionOutline = (ctx: PlanCtx, region: readonly Rect[], attrs: Record<string, string>) =>
  outlineEdges(region, ctx.input.wall / 2 - OUTLINE_IN).flatMap((e) =>
    ctx.lineParts(e.vertical, e.at, e.a, e.b).map((q) =>
      s("line", { ...ctx.lineAt(e.vertical, e.at, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": DIV_PX, "stroke-linecap": "square", ...attrs }),
    ),
  );

/** A drawer rectangle's outlines on the walls round it, one per tile. */
export const wallOutlinesOf = (ctx: PlanCtx) => {
  const walls = ctx.input.dividers.filter((v) => !v.seam);
  return (rect: Rect) => wallOutlines(rect, ctx.tiles.map((p) => p.t), walls, ctx.X, ctx.Y, { radius: ctx.radius, stroke: DIV_PX });
};

/** Ground: each tile's share of the drawer (the gap is drawn over it). */
export function groundLayer(ctx: PlanCtx): SVGElement[] {
  const { X, Y, k, radius: r } = ctx;
  /** Corner radii of a tile: rounded only at the insert's own corners. */
  const radii = ({ outer: o }: Pick<ExplodedTile, "outer">) => [o.left && o.back, o.right && o.back, o.right && o.front, o.left && o.front].map((round) => (round ? r : 0));
  return ctx.tiles.map(({ t }) => {
    const g = t.region;
    return s("path", { d: roundRect(X(g.x0 + t.dx), Y(g.y1 + t.dy), (g.x1 - g.x0) * k, (g.y1 - g.y0) * k, radii(t)), fill: "#fff", "data-drawer": "" });
  });
}

/**
 * Compartments in their colours, each one colour across the tiles it spans, so tiles don't read as
 * compartments (#100); then those a Size row also resizes, hatched teal (#134). The gap and the walls go over them.
 */
export function floorsLayer(ctx: PlanCtx): SVGElement[] {
  const { input, X, Y, k } = ctx;
  const out: SVGElement[] = [];
  for (const [id, c] of input.raw) {
    const fill = input.colors.get(id)?.tint;
    if (!fill) continue;
    if (c.parts) {
      // A notched one (#151) as one path, so no seam shows between its parts.
      const d = floorPieces(ctx, c).map((p) => `M${X(p.x + p.dx)} ${Y(p.y + p.d + p.dy)}h${p.w * k}v${p.d * k}h${-p.w * k}z`).join("");
      out.push(s("path", { d, fill, class: "nohit", "data-cell-fill": id }));
      continue;
    }
    for (const p of floorPieces(ctx, c)) out.push(s("rect", { ...rectOf(ctx, p), fill, class: "nohit", "data-cell-fill": id }));
  }
  if (!input.resize?.resized.length) return out;
  const hatch = s("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: TEAL, "stroke-opacity": 0.28, "stroke-width": 3 });
  out.push(s("defs", {}, s("pattern", { id: "rz-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, hatch)));
  for (const id of input.resize.resized) {
    const c = input.raw.get(id);
    if (!c) continue;
    for (const p of floorPieces(ctx, c)) out.push(s("rect", { ...rectOf(ctx, p), fill: "url(#rz-hatch)", class: "nohit resized" }));
  }
  return out;
}

/** Gaps (#202): nothing printed, hatched grey, out to the seams' lines and the drawer's edge. `defs` goes under the compartments' hit areas, `areas` over them. */
export function gapsLayer(ctx: PlanCtx): { defs: SVGElement[]; areas: SVGElement[] } {
  const { input, X, Y, k } = ctx;
  if (!input.gaps?.length) return { defs: [], areas: [] };
  const hatch = s(
    "pattern",
    { id: "gap-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
    s("rect", { width: 8, height: 8, fill: "#F4F5F7" }),
    s("rect", { width: 1.3, height: 8, fill: "#C3C9D1" }),
  );
  const areas: SVGElement[] = [];
  for (const g of input.gaps) {
    const r = gapBox(g, input.size, input.wall);
    areas.push(s("rect", { x: X(r.x), y: Y(r.y + r.d), width: r.w * k, height: r.d * k, fill: "url(#gap-hatch)", class: "gap", "data-gap": g.id }));
    if (r.w * k > 110 && r.d * k > 30) areas.push(s("text", { x: X(r.x + r.w / 2), y: Y(r.y + r.d / 2) + 4, class: "gap-t" }, `Empty · ${mm(g.w)} × ${mm(g.d)}`));
  }
  return { defs: [s("defs", {}, hatch)], areas };
}

/** Tile ids, and the boxes they take (px) for the height tags to keep off (#242); `outlines` (a tile too large) go on top of the walls. */
export function tileIdsLayer(ctx: PlanCtx): { ids: SVGElement[]; outlines: SVGElement[]; boxes: Box[] } {
  const ids: SVGElement[] = [];
  const outlines: SVGElement[] = [];
  const boxes: Box[] = [];
  for (const t of ctx.input.tiles) {
    const p = ctx.tiles.find((x) => x.t.id === t.id);
    if (!p) continue;
    const b = p.drawn;
    ids.push(s("text", { x: b.r - TILE_ID_INSET, y: b.b - TILE_ID_INSET, "text-anchor": "end", class: "tile-id" }, t.id));
    boxes.push({ l: b.r - TILE_ID_INSET - t.id.length * 6.5, r: b.r - TILE_ID_INSET, t: b.b - TILE_ID_INSET - 9, b: b.b - TILE_ID_INSET + 2 });
    if (!t.fits) outlines.push(s("rect", { ...box({ l: b.l + 1.5, t: b.t + 1.5, r: b.r - 1.5, b: b.b - 1.5 }), fill: "none", stroke: ORANGE, "stroke-width": 3, class: "nohit" }));
  }
  return { ids, outlines, boxes };
}

/** Compartments' hit areas (they run on under the gap: it blocks nothing). */
export function cellHitsLayer(ctx: PlanCtx): SVGElement[] {
  const { input } = ctx;
  return [...input.raw].flatMap(([id, c]) => {
    const sel = cellSelected(input.selection, id);
    return floorPieces(ctx, c).map((p) => s("rect", { class: `cmp${sel ? " selected" : ""}`, ...rectOf(ctx, p), "data-cell": id }));
  });
}

/** The inspector's split preview: dashed divider centrelines across a compartment. */
export function previewLines(ctx: PlanCtx): SVGElement[] {
  if (!ctx.input.preview) return [];
  const { cell: c, axis, centres } = ctx.input.preview;
  const vertical = axis === "x";
  return centres.flatMap((at) =>
    ctx.lineParts(vertical, at, ...across(c, vertical)).map((p) => s("line", { ...ctx.lineAt(vertical, at, p.a, p.b, p.dx, p.dy), stroke: TEAL, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" })),
  );
}

export type SizeLabel = { c: Compartment; sel: boolean; text: string; cx: number; cy: number; fits: boolean };

/** Compartment sizes, placed before the walls so their height tags keep off them (#242). */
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

/** What a height tag keeps off, px (#242): the size labels shown (text and underline) and the tile ids; the tags add themselves as they're placed. */
export const tagRoom = (labels: readonly SizeLabel[], tileIds: readonly Box[]): Box[] => [
  ...labels.filter((q) => q.fits || q.sel).map(({ text, cx, cy }) => ({ l: cx - (text.length * 6.6) / 2, r: cx + (text.length * 6.6) / 2, t: cy - 7, b: cy + 10 })),
  ...tileIds,
];

/** The compartment size labels; a shrunk one's underlined, with its size before the seam wall. */
export function labelsLayer(ctx: PlanCtx, labels: readonly SizeLabel[]): SVGElement[] {
  const els: SVGElement[] = [];
  for (const { c, sel, text, cx, cy, fits } of labels) {
    const raw = ctx.input.raw.get(c.id);
    const g = s("g", { class: `lbl${fits || sel ? "" : " small"}${sel ? " sel" : ""}`, "data-cell": c.id });
    g.append(s("text", { x: cx, y: cy }, text));
    if (isShrunk(c, raw)) {
      const tw = text.length * 6.1;
      const underline = s("line", { x1: cx - tw / 2, x2: cx + tw / 2, y1: cy + 8, y2: cy + 8, class: "dotted" });
      g.append(underline);
      g.append(s("title", {}, `${mm(raw!.w)} × ${mm(raw!.d)} before the seam wall`));
      g.classList.add("shrunk");
      ctx.hi.shrunk.push(s("g", { class: "lbl" }, s("text", { x: cx, y: cy }, text), underline.cloneNode()));
    }
    els.push(g);
  }
  return els;
}

/** A divider as the layers below draw it: where it stands, what of it is selected, its lines. */
type DividerGeom = ReturnType<typeof dividerGeom>;

function dividerGeom(ctx: PlanCtx, v: GeneratedDivider) {
  const { input } = ctx;
  // Joined across crossings (#181), it is one wall with the one selected.
  const picked = input.selection?.kind === "divider" ? input.selection : null;
  /** A part of this divider selected (#181): only its segments are the wall selected. */
  const part = picked?.id === v.id ? picked.part : undefined;
  const sel = !!picked && ((picked.id === v.id && !part) || !!input.joined?.includes(v.id));
  const vertical = v.axis === "x";
  const c = dividerLine(v);
  const [a, b] = dividerEnds(v);
  const pieces = ctx.piecesOf(v);
  const withLine = (p: { a: number; b: number; dx: number; dy: number }) => ({ ...p, l: ctx.lineAt(vertical, c, p.a, p.b, p.dx, p.dy) });
  const spans = seamSpans(v, pieces);
  const parts = spans.flatMap(([p, q]) => ctx.lineParts(vertical, c, p, q)).map(withLine);
  /** A stepped wall (#151): its segment bands and the jogs between them, each a line on its centre. */
  const stepped = !v.seam && v.pieces?.length ? steppedLines(ctx, v.pieces, vertical, input.wall) : undefined;
  /** A stepped seam divider (#152): its moved segments and jogs stand off the seam, single walls drawn like any other. */
  const offSeam = v.seam && v.pieces?.length ? steppedLines(ctx, v.pieces, vertical, input.wall, c).filter((p) => p.off) : [];
  return { v, picked, part, sel, vertical, c, a, b, pieces, withLine, spans, parts, stepped, offSeam };
}

/** From a seam's centreline to the centre of the wall on `side` of it (−1: left / front), px. */
const wallPx = (vertical: boolean, side: -1 | 1) => (vertical ? side : -side) * (SEAM_GAP_PX / 2 + DIV_PX / 2);
const nudge = <L extends Line>(l: L, vertical: boolean, px: number): L => (vertical ? { ...l, x1: l.x1 + px, x2: l.x2 + px } : { ...l, y1: l.y1 + px, y2: l.y2 + px });

/** A divider's own lines; a seam divider has none on its line (the gap and both tiles' walls show it), only its parts off it or not a seam (#152, #188). */
function dividerWalls(ctx: PlanCtx, g: DividerGeom): SVGElement[] {
  const { v, sel, vertical, c, a, b } = g;
  const line = (l: Line) => s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX });
  const out = g.offSeam.map(({ l }) => line(l));
  // A seam along some parts of a wall cut at crossings (#188): the others are walls drawn like any other.
  if (v.seam && v.parts?.some((q) => !q.seam)) {
    const ps = v.parts;
    const unseamed = ps.flatMap((q, k): [number, number][] => (q.seam ? [] : [[k === 0 ? a : ps[k - 1].to, k === ps.length - 1 ? b : ps[k + 1].from]]));
    out.push(...unseamed.flatMap(([p, q]) => ctx.lineParts(vertical, c, p, q)).map((p) => line(g.withLine(p).l)));
  }
  if (!v.seam) out.push(...(g.stepped ?? g.parts).map(({ l }) => line(l)));
  return out;
}

/**
 * A divider's hit lines. A press on a wall's selects the whole wall, every time (#180), and a drag that
 * follows moves all of it. A seam's line never drags (#214): a tap there selects the seam where Join or
 * Merge applies (#224), all of it or (`data-stretch`, over it) the stretch tapped (#259), and does nothing
 * elsewhere. On the seam's line it says which seam it is (#209): an auto seam looks like any other.
 */
function dividerHits(ctx: PlanCtx, g: DividerGeom): SVGElement[] {
  const { v, vertical, c } = g;
  const out: SVGElement[] = [];
  const taps = v.seam ? ctx.input.seamTaps?.get(v.id) : undefined;
  const whole = taps?.find((x) => !x.stretch);
  const seamHit = (l: Line, tap?: { label: string; stretch?: readonly string[] }) =>
    s("line", {
      ...l,
      class: `dv-hit seam-hit${tap ? " tap" : ""}`,
      "data-div": v.id,
      "data-seam": v.seamMode === "on" ? "on" : "auto",
      ...(tap ? { tabindex: "0", role: "button", "aria-label": tap.label } : {}),
      ...(tap?.stretch ? { "data-stretch": tap.stretch.join(" ") } : {}),
      style: `stroke-width:${tap ? ctx.seamHitPx : ctx.hitPx}px`,
    });
  const onSeam = v.seam ? g.parts : [];
  for (const line of onSeam) {
    out.push(seamHit(line.l, whole && { label: whole.label }));
    // Its stretches a tap selects (#259), over the line, each where it lies.
    for (const tap of taps?.filter((x) => x.stretch) ?? []) {
      const span = stretchSpan(ctx.input.segments, v.id, tap.stretch!);
      if (!span) continue;
      const [from, to] = [Math.max(span[0], line.a), Math.min(span[1], line.b)];
      if (to > from) out.push(seamHit(ctx.lineAt(vertical, c, from, to, line.dx, line.dy), tap));
    }
  }
  for (const { l } of v.seam ? g.offSeam : (g.stepped ?? g.parts)) out.push(s("line", { ...l, class: `dv-hit ${v.axis}`, "data-div": v.id, style: `stroke-width:${ctx.hitPx}px` }));
  return out;
}

/**
 * A divider's teal marks: moved by the selected compartment's Size row (#134, #173); a part of a wall cut at a
 * crossing selected, or one joined to it (#181), with handles on its ends; the wall selected, or both walls of
 * a seam (#202), or of its stretch (#259), and the seam's pill anchor over its midpoint (#222).
 */
function dividerSelection(ctx: PlanCtx, g: DividerGeom): SVGElement[] {
  const { input, lineParts, lineAt } = ctx;
  const { v, picked, part, sel, vertical, c, a, b } = g;
  const out: SVGElement[] = [];
  for (const m of input.resize?.moving.filter((m) => m.id === v.id) ?? []) {
    // Moved segments (#173): those alone, where they stand.
    const lines = m.segments
      ? input.segments.filter((x) => x.dividerId === v.id && m.segments!.includes(segmentKey(x.cells))).flatMap((x) => segmentLines(ctx, x))
      : (g.stepped ?? g.parts).map((p) => p.l);
    for (const l of lines) out.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit moving" }));
  }
  const joinedHere = input.joinedSegments?.filter((x) => x.dividerId === v.id) ?? [];
  if (part || joinedHere.length) {
    const ps = input.segments
      .filter((x) => x.dividerId === v.id && (part?.includes(segmentKey(x.cells)) || joinedHere.some((j) => segmentKey(j.cells) === segmentKey(x.cells))))
      .flatMap((x) => lineParts(vertical, segmentLine(x), x.from, x.to).map((q) => ({ a: q.a, b: q.b, l: lineAt(vertical, segmentLine(x), q.a, q.b, q.dx, q.dy) })));
    for (const { l } of ps) out.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit part sel-anchor" }));
    if (ps.length) {
      const first = ps.reduce((p, q) => (q.a < p.a ? q : p));
      const last = ps.reduce((p, q) => (q.b > p.b ? q : p));
      for (const [hx, hy] of [[first.l.x1, first.l.y1], [last.l.x2, last.l.y2]]) {
        out.push(s("rect", { x: hx - HANDLE_PX / 2, y: hy - HANDLE_PX / 2, width: HANDLE_PX, height: HANDLE_PX, class: "handle" }));
      }
    }
  }
  if (!sel) return out;
  const stretchKeys = picked?.id === v.id && v.seam ? picked.stretch : undefined;
  const stretch = stretchKeys && stretchSpan(input.segments, v.id, stretchKeys);
  // A stretch no longer on the seam: nothing of it to mark.
  if (stretchKeys && !stretch) return out;
  /** A seam divider's parts on one side of the seam (of `sp`: all of it), each on its tile's wall there. */
  const wallParts = (side: -1 | 1, sp: readonly [number, number][] = g.spans) =>
    sp
      .flatMap(([p, q]) => ctx.ex.pieces(vertical ? { x: side < 0 ? c - 0.01 : c, y: p, w: 0.01, d: q - p } : { x: p, y: side < 0 ? c - 0.01 : c, w: q - p, d: 0.01 }))
      .map((p) => g.withLine(vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }))
      .map((p) => ({ ...p, l: nudge(p.l, vertical, wallPx(vertical, side)) }));
  const lines = !v.seam ? [g.stepped ?? g.parts] : [wallParts(-1, stretch && [stretch]), wallParts(1, stretch && [stretch])];
  for (const ps of lines) {
    for (const { l } of ps) out.push(s("line", { ...l, stroke: TEAL, "stroke-width": v.seam ? DIV_PX : DIV_PX + 2, class: v.seam ? "nohit" : "nohit sel-anchor" }));
  }
  if (v.seam) {
    const m = stretch ? (stretch[0] + stretch[1]) / 2 : (a + b) / 2;
    const [dx, dy] = ctx.ex.offsetAt(vertical ? c : m, vertical ? m : c);
    // Focusable, so a seam picked from the keyboard keeps the focus (#222).
    out.push(s("rect", { x: ctx.X((vertical ? c : m) + dx), y: ctx.Y((vertical ? m : c) + dy), width: 0.01, height: 0.01, fill: "none", class: "nohit sel-anchor seam-anchor", tabindex: "-1", "data-seam": v.id }));
  }
  // A stepped seam divider's pieces off the seam (#152), teal too.
  for (const { l } of g.offSeam) out.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit" }));
  return out;
}

/** Where a divider's notch and height go (#188): each part of a wall cut at a crossing with settings of its own, centred on it; else the wall's middle as built (#152). */
const marksOf = (g: DividerGeom) => {
  const { v, a, b } = g;
  const mid = notchCentre(v);
  return v.parts
    ? v.parts.map((q) => ({ at: (q.from + q.to) / 2, from: q.from, to: q.to, notchAt: q.notchAt ?? (q.from + q.to) / 2, notch: q.effectiveNotch, seam: q.seam, height: q.height === undefined ? undefined : q.effectiveHeight }))
    : [{ at: mid, from: a, to: b, notchAt: mid, notch: v.effectiveNotch, seam: v.seam, height: v.height === undefined ? undefined : v.effectiveHeight }];
};

/** Plan px of a point `along` divider `g`, on its line (on a stepped wall, the segment there), through the tile holding it. */
function alongPx(ctx: PlanCtx, g: DividerGeom, along: number, side = 0) {
  const { v, vertical } = g;
  const piece = g.pieces.find(({ axis, rect }) => axis === v.axis && across(rect, vertical)[0] <= along && along <= across(rect, vertical)[1]);
  const cc = piece ? (vertical ? piece.rect.x + piece.rect.w / 2 : piece.rect.y + piece.rect.d / 2) : g.c;
  const [x, y] = vertical ? [cc + side * 0.005, along] : [along, cc + side * 0.005];
  const [dx, dy] = ctx.ex.offsetAt(x, y);
  return vertical ? { x: ctx.X(cc + dx), y: ctx.Y(along + dy) } : { x: ctx.X(along + dx), y: ctx.Y(cc + dy) };
}

/** A divider's finger notches: the notch section of the wall, light grey; a seam divider's on both tiles' walls. */
function dividerNotches(ctx: PlanCtx, g: DividerGeom): SVGElement[] {
  const out: SVGElement[] = [];
  for (const mark of marksOf(g)) {
    if (!mark.notch) continue;
    const n = mark.notch.width * ctx.k;
    for (const side of mark.seam ? ([-1, 1] as const) : ([0] as const)) {
      const m = alongPx(ctx, g, mark.notchAt, side);
      const off = side ? wallPx(g.vertical, side) : 0;
      const r = g.vertical ? { x: m.x + off - DIV_PX / 2, y: m.y - n / 2, width: DIV_PX, height: n } : { x: m.x - n / 2, y: m.y + off - DIV_PX / 2, width: n, height: DIV_PX };
      out.push(s("rect", { ...r, fill: g.sel ? NOTCH_SEL : NOTCH, class: "nohit" }));
      const ring = { x: r.x - RING_GAP, y: r.y - RING_GAP, width: r.width + 2 * RING_GAP, height: r.height + 2 * RING_GAP };
      ctx.hi.notch.push(s("rect", { ...r, fill: TEAL }), s("rect", { ...ring, rx: RING_GAP, fill: "none", stroke: TEAL, "stroke-width": RING_PX }));
    }
  }
  return out;
}

/**
 * A divider's bare "H40" heights: above a left-to-right divider, right of a front-to-back one; clear of the
 * line and the notch, slid along the wall off what `taken` holds (#242), which each tag joins.
 */
function dividerHeights(ctx: PlanCtx, g: DividerGeom, taken: Box[]): SVGElement[] {
  const { vertical } = g;
  const out: SVGElement[] = [];
  for (const mark of marksOf(g)) {
    if (mark.height === undefined) continue;
    const m = alongPx(ctx, g, mark.at);
    const tw = 7 + mm(mark.height).length * 6.8;
    const box: Box = vertical ? { l: m.x + DIV_PX / 2 + 4.5, r: m.x + DIV_PX / 2 + 4.5 + tw, t: m.y - 7, b: m.y + 7 } : { l: m.x - tw / 2, r: m.x + tw / 2, t: m.y - 18, b: m.y - 4 };
    const ends = [alongPx(ctx, g, mark.from), alongPx(ctx, g, mark.to)].map((p) => (vertical ? p.y : p.x));
    const slide = tagSlide(box, vertical ? "y" : "x", [ends[0], ends[1]], taken);
    taken.push(vertical ? { ...box, t: box.t + slide, b: box.b + slide } : { ...box, l: box.l + slide, r: box.r + slide });
    const pos = vertical ? { x: m.x + DIV_PX / 2 + 4.5, y: m.y + slide, "text-anchor": "start" } : { x: m.x + slide, y: m.y - 11, "text-anchor": "middle" };
    const tag = s("text", { ...pos, class: "hlbl" }, s("tspan", { class: "hlbl-h" }, "H"), s("tspan", { class: "hlbl-v" }, mm(mark.height)));
    out.push(tag);
    ctx.hi.height.push(tag.cloneNode(true) as SVGElement);
  }
  return out;
}

/** The dividers: their lines (`walls`, with the floors), teal marks and notches (`overlays`), height tags and hit lines. */
export function dividersLayer(ctx: PlanCtx, taken: Box[]) {
  const walls: SVGElement[] = [];
  const overlays: SVGElement[] = [];
  const tags: SVGElement[] = [];
  const hits: SVGElement[] = [];
  for (const v of ctx.input.dividers) {
    const g = dividerGeom(ctx, v);
    walls.push(...dividerWalls(ctx, g));
    hits.push(...dividerHits(ctx, g));
    overlays.push(...dividerSelection(ctx, g), ...dividerNotches(ctx, g));
    tags.push(...dividerHeights(ctx, g, taken));
  }
  return { walls, overlays, tags, hits };
}

/**
 * The selected compartment's printed piece's walls (#214), each a grip (`data-piece-wall`, its index);
 * dragged, it pushes or pulls the pieces it touches. Placed by the piece's own tile (`probe`, just inside
 * it), never across a seam's gap. The wall its Size row moves, teal along it (`overlays`).
 */
export function pieceWallsLayer(ctx: PlanCtx): { overlays: SVGElement[]; hits: SVGElement[] } {
  const overlays: SVGElement[] = [];
  const hits: SVGElement[] = [];
  (ctx.input.pieceWalls ?? []).forEach((pw, i) => {
    const vertical = pw.axis === "x";
    for (const q of ctx.lineParts(vertical, pw.probe, pw.a, pw.b)) {
      const l = ctx.lineAt(vertical, pw.line, q.a, q.b, q.dx, q.dy);
      const mx = (l.x1 + l.x2) / 2;
      const my = (l.y1 + l.y2) / 2;
      const [gw, gh] = vertical ? [8, 26] : [26, 8];
      if (pw.on) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit moving" }));
      hits.push(s("rect", { x: mx - gw / 2, y: my - gh / 2, width: gw, height: gh, rx: 4, class: `handle piece-grip${pw.on ? " on" : ""}` }));
      hits.push(s("line", { ...l, class: `dv-hit piece-hit ${pw.axis}`, "data-piece-wall": String(i), style: `stroke-width:${ctx.hitPx}px` }));
    }
  });
  return { overlays, hits };
}

/**
 * The seam gaps, white over everything below, then each tile's wall, the same weight as the dividers
 * (`under`). The drawer's walls answer a click (#180): only its outer sides, never a tile's wall along a seam.
 */
export function seamsLayer(ctx: PlanCtx): { under: SVGElement[]; drawerHits: SVGElement[] } {
  const under: SVGElement[] = [];
  for (const p of ctx.tiles) {
    for (const g of p.strips) {
      under.push(s("rect", { ...box(g), fill: "#fff", class: "nohit" }));
      ctx.hi.seam.push(s("rect", { ...box(g), fill: TEAL }));
    }
  }
  for (const p of ctx.tiles) under.push(s("path", { d: p.wall, fill: "none", stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
  const drawerHits = ctx.tiles.flatMap((p) => outerWallLines(p.drawn, p.t.outer, DIV_PX).map((l) => s("line", { ...l, class: "drawer-hit", "data-drawer-wall": "" })));
  return { under, drawerHits };
}

/**
 * Forced floor seams: open edges; assembled, a tick across the gap at each end (`ticks`). Inside one
 * compartment, so dashed along its line (the only dashed seam, #209); inert like any seam (#214), a hit
 * line (`data-forced`) only to take the press. And a stepped seam where its wall moved off the line
 * (#242): through that compartment's floor, dashed too.
 */
export function floorSeamsLayer(ctx: PlanCtx): { overlays: SVGElement[]; hits: SVGElement[]; ticks: SVGElement[] } {
  const { input, lineParts, lineAt } = ctx;
  const overlays: SVGElement[] = [];
  const hits: SVGElement[] = [];
  const ticks: SVGElement[] = [];
  input.forcedSeams.forEach((f, i) => {
    const vertical = f.axis === "x";
    const on = input.selection?.kind === "forced" && input.selection.id === String(i);
    for (const q of lineParts(vertical, f.position, ...f.span)) {
      const l = lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy);
      ctx.hi.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": SEAM_GAP_PX }));
      overlays.push(s("line", { ...l, stroke: on ? TEAL : INK, "stroke-width": on ? DIV_PX : 1.6, "stroke-dasharray": "7 5", class: `nohit floor-seam${on ? " sel-anchor" : ""}` }));
      hits.push(s("line", { ...l, class: "dv-hit seam-hit", "data-forced": String(i), style: `stroke-width:${ctx.hitPx}px` }));
    }
  });
  for (const f of input.floorSeams ?? []) {
    const vertical = f.axis === "x";
    for (const q of lineParts(vertical, f.position, ...f.span)) {
      const l = lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy);
      ctx.hi.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": SEAM_GAP_PX }));
      overlays.push(s("line", { ...l, stroke: INK, "stroke-width": 1.6, "stroke-dasharray": "7 5", class: "nohit floor-seam" }));
    }
  }
  if (!ctx.ex.split) {
    for (const f of input.forcedSeams) {
      for (const l of forcedTicks(f, input.size, ctx.X, ctx.Y, DIV_PX, input.forcedSeams)) {
        ticks.push(s("line", { ...l, stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
        ctx.hi.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX }));
      }
    }
  }
  return { overlays, hits, ticks };
}

/**
 * The selected compartment (or printed piece) teal over its walls, exactly on them (#139). Notched (#152),
 * or bounded by a moved segment (#173), by its floor's outline (the walls inside a piece filled, so only
 * its outer walls show); else the walls round its box (`outlinesOf`).
 */
export function selectionOutline(ctx: PlanCtx, outlinesOf: (rect: Rect) => string[]): SVGElement[] {
  const { input } = ctx;
  if (input.selection?.kind !== "cell") return [];
  const ids = selectedCells(input.selection);
  const cells = ids.map((id) => input.raw.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
  const shown = ids.map((id) => input.compartments.find((c) => c.id === id)).filter((c): c is Compartment => !!c);
  if (shown.some((c) => outlinedByFloor(c, input.segments))) {
    const region = fillGaps(shown.flatMap((c) => floorRects(c)), pieceGap(input.wall, input.tileGap));
    return regionOutline(ctx, region, { class: "nohit sel-outline sel-anchor" });
  }
  if (!cells.length) return [];
  const x0 = Math.min(...cells.map((c) => c.x));
  const y0 = Math.min(...cells.map((c) => c.y));
  const rect = { x: x0, y: y0, w: Math.max(...cells.map((c) => c.x + c.w)) - x0, d: Math.max(...cells.map((c) => c.y + c.d)) - y0 };
  return outlinesOf(rect).map((d) => s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, class: "nohit sel-outline sel-anchor" }));
}

/** A gap selected (#202): a dashed teal outline just inside it. */
export function gapSelection(ctx: PlanCtx): SVGElement[] {
  const { input, X, Y, k } = ctx;
  const sel = input.selection;
  const g = sel?.kind === "gap" ? input.gaps?.find((x) => x.id === sel.id) : undefined;
  if (!g) return [];
  const r = gapBox(g, input.size, input.wall);
  const inset = 3;
  return [
    s("rect", {
      x: X(r.x) + inset,
      y: Y(r.y + r.d) + inset,
      width: Math.max(r.w * k - 2 * inset, 0),
      height: Math.max(r.d * k - 2 * inset, 0),
      rx: 4,
      fill: "rgba(11,122,112,.07)",
      stroke: TEAL,
      "stroke-width": 2.5,
      "stroke-dasharray": "6 4",
      class: "nohit sel-anchor",
    }),
  ];
}

/** Ruler strips along the front and left edges (following the outer tiles), FRONT and the sizes in them. */
export function rulers(ctx: PlanCtx): SVGElement[] {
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
    s("rect", { x: L, y: F + near, width: R - L, height: STRIP_PX, class: "strip" }),
    s("rect", { x: L - far, y: B, width: STRIP_PX, height: F - B, class: "strip" }),
    s("rect", { x: L - far, y: F + near, width: STRIP_PX, height: STRIP_PX, class: "strip-corner" }),
    s("text", { x: L + 10, y: F + mid, class: "strip-t front" }, "FRONT"),
    s("text", { x: R - 10, y: F + mid, class: "strip-t", "text-anchor": "end" }, `${mm(w)} mm`),
    s("text", { x: left, y: (B + F) / 2, class: "strip-t", "text-anchor": "middle", transform: `rotate(-90 ${left} ${(B + F) / 2})` }, `${mm(d)} mm`),
  ];
}
