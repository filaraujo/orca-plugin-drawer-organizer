import { Fragment, createElement, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import type { Axis, GeneratedDivider, Rect, WallSegment } from "../../../core/index.js";
import { cx } from "../../cx.js";
import { mm } from "../../format.js";
import { planMarks, type MarkKind } from "../../legend.js";
import { TEAL } from "../../modelface.js";
import { DRAG_MM, inlineSnap } from "../../wallpick.js";
import { HIT_MM, dividerLine, hitAt } from "../../planhit.js";
import type { PlanEvents, PlanFrame, PlanHandle, PlanInput, Selection } from "../../plan.js";
import { createStore, useStore } from "../../store.js";
import {
  DIV_PX,
  cellHitsLayer,
  dividersLayer,
  floorSeamsLayer,
  floorsLayer,
  gapSelection,
  gapsLayer,
  groundLayer,
  labelsLayer,
  pieceWallsLayer,
  planContext,
  previewLines,
  rulers,
  seamsLayer,
  segmentLine,
  selectionOutline,
  sizeLabels,
  tagRoom,
  tileIdsLayer,
  wallOutlinesOf,
  type Els,
  type PlanCtx,
} from "../../planlayers.js";

const HIT_PX = 20;
const SEAM_TOUCH_PX = 36;
const TAG_H = 22;
const VEIL_OPACITY = 0.6;
/** The plan's svg: its text in the page's font. */
const PLAN = "[&_text]:[font-family:inherit]";

export interface PlanProps {
  input: PlanInput | undefined;
  frame: PlanFrame | undefined;
  /** The opacity of the size labels, which fade as the view tilts. */
  labelOpacity?: number;
  /** A compartment under the pointer elsewhere (the tiles bar), outlined dashed. */
  hover?: Rect | null;
  /** The Legend row under the pointer: its marks are shown over a veil. */
  highlight?: MarkKind | null;
  events: PlanEvents;
  handle?: PlanHandle;
  /** After each draw, with the plan in the page. */
  onDrawn?: () => void;
  onMarks?: (kinds: MarkKind[]) => void;
}

/** A wall being dragged: where it was pressed, and its line and the lines it snaps to. */
type Drag = { start: number; axis: Axis; moved: boolean; line: number; snaps: number[]; tap?: () => void };
/** The dragged wall's line now, and whether it snapped to another. */
type Live = { axis: Axis; at: number; snapped: boolean };

const layer = (els: Els) => createElement(Fragment, null, ...els);

/** Everything drawn from the plan's input at one frame, in the order it's drawn. */
function drawPlan(input: PlanInput, frame: PlanFrame) {
  const hitPx = Math.max(HIT_PX, HIT_MM * frame.k);
  const seamHitPx = Math.max(hitPx, matchMedia("(pointer: coarse)").matches ? SEAM_TOUCH_PX : 0);
  const ctx = planContext(input, frame, hitPx, seamHitPx);
  const gaps = gapsLayer(ctx);
  const tileIds = tileIdsLayer(ctx);
  const preview = previewLines(ctx);
  const labels = sizeLabels(ctx);
  const dividers = dividersLayer(ctx, tagRoom(labels, tileIds.boxes));
  const grips = pieceWallsLayer(ctx);
  const seams = seamsLayer(ctx);
  const floorSeams = floorSeamsLayer(ctx);
  const outlinesOf = wallOutlinesOf(ctx);
  const below = [...groundLayer(ctx), ...floorsLayer(ctx), ...gaps.defs, ...tileIds.ids, ...cellHitsLayer(ctx), ...gaps.areas];
  const walls = [...dividers.walls, ...seams.under, ...floorSeams.ticks, ...selectionOutline(ctx, outlinesOf)];
  const overlays = [...seams.drawerHits, ...tileIds.outlines, ...dividers.overlays, ...grips.overlays, ...floorSeams.overlays];
  const hits = [...dividers.tags, ...floorSeams.hits, ...dividers.hits, ...grips.hits];
  const above = [...labelsLayer(ctx, labels), ...gapSelection(ctx), ...rulers(ctx)];
  return { ctx, outlinesOf, preview, below, walls, overlays, hits, above, marks: ctx.hi };
}

function snapGuide(ctx: PlanCtx, live: Live | null): Els {
  if (!live?.snapped) return [];
  const vertical = live.axis === "x";
  const { at } = live;
  return ctx
    .lineParts(vertical, at, 0, vertical ? ctx.input.size.d : ctx.input.size.w)
    .map((q) => <line {...ctx.lineAt(vertical, at, q.a, q.b, q.dx, q.dy)} stroke={TEAL} strokeWidth={1.5} strokeDasharray="6 4" className="pointer-events-none snap-guide" />);
}

function dragTag(ctx: PlanCtx, live: Live | null) {
  if (!live) return null;
  const { X, Y, input } = ctx;
  const vertical = live.axis === "x";
  const text = mm(live.at);
  const w = text.length * 7.5 + 16;
  const x = vertical ? X(live.at) : X(input.size.w) + 6 - w - 6;
  const y = vertical ? Y(input.size.d) - TAG_H - 6 : Y(live.at) - TAG_H / 2;
  const left = vertical ? x - w / 2 : x;
  return (
    <g className="pointer-events-none drag-tag">
      <rect x={left} y={y} width={w} height={TAG_H} rx={6} fill="#15191E" />
      <text x={left + w / 2} y={y + TAG_H / 2 + 4} textAnchor="middle" fill="#fff" className="text-[11.5px] font-semibold">
        {text}
      </text>
    </g>
  );
}

const snapLines = (segments: readonly WallSegment[], axis: Axis, start: number, skip: (seg: WallSegment) => boolean) => {
  const out = new Set<number>();
  for (const seg of segments) {
    if (seg.axis !== axis || skip(seg)) continue;
    const at = segmentLine(seg);
    if (Math.abs(at - start) > 1e-6) out.add(Math.round(at * 1000) / 1000);
  }
  return [...out];
};

const capture = (el: Element, pointerId: number) => {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // The pointer is already gone.
  }
};

/** The plan: the drawer from above, its compartments, walls and seams, and the walls' drags. */
export function Plan(props: PlanProps) {
  const { input, frame, labelOpacity = 1, onMarks } = props;
  const markKey = input ? planMarks(input).join() : "";
  useEffect(() => {
    onMarks?.(markKey ? (markKey.split(",") as MarkKind[]) : []);
  }, [markKey, onMarks]);
  if (!input || !frame) return <svg className={PLAN} data-plan="" style={{ "--lbl": String(labelOpacity) } as CSSProperties} />;
  return <DrawnPlan {...props} input={input} frame={frame} />;
}

function DrawnPlan({ input, frame, labelOpacity = 1, hover = null, highlight = null, events, handle, onDrawn }: PlanProps & { input: PlanInput; frame: PlanFrame }) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const seamPress = useRef<{ x: number; y: number; sel: Selection } | null>(null);
  const justDragged = useRef(false);
  const focusSeam = useRef<string | null>(null);
  // A store, not state: a pointer move draws the dragged wall's guide in the same commit as the design it moved.
  const [liveStore] = useState(() => createStore<{ live: Live | null }>({ live: null }));
  const live = useStore(liveStore, (s) => s.live);
  const setLive = (next: Live | null) => liveStore.set({ live: next });

  const drawn = drawPlan(input, frame);
  const editable = frame.editable;
  const k = frame.k;

  useLayoutEffect(() => {
    handle?.attach(svg.current);
    return () => handle?.attach(null);
  }, [handle]);

  useLayoutEffect(() => {
    const id = focusSeam.current;
    if (id) {
      const el = svg.current?.querySelector<SVGElement>(`[data-seam-anchor="${id}"]`);
      if (el) {
        focusSeam.current = null;
        el.focus({ preventScroll: true });
      }
    }
    onDrawn?.();
  });

  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    const x = (e.clientX - r.left - frame.ox) / k;
    const y = (frame.oy - (e.clientY - r.top)) / k;
    return frame.exploded.unshift(x, y);
  };
  const beginDrag = (e: PointerEvent, axis: Axis, line: number, snaps: number[]) => {
    drag.current = { start: axis === "x" ? e.clientX : e.clientY, axis, moved: false, line, snaps };
    setLive(null);
  };

  const seamTapOf = (el: Element): Selection => {
    if (!el.hasAttribute("data-tap")) return null;
    const id = el.getAttribute("data-div")!;
    const stretch = el.getAttribute("data-stretch");
    const tap = input.seamTaps?.get(id)?.find((t) => (t.stretch?.join(" ") ?? null) === stretch);
    return tap ? { kind: "divider", id, ...(tap.stretch ? { stretch: tap.stretch } : {}) } : null;
  };

  const pressWall = (e: PointerEvent<SVGSVGElement>, v: GeneratedDivider) => {
    capture(e.currentTarget, e.pointerId);
    events.select({ kind: "divider", id: v.id });
    const c = dividerLine(v);
    beginDrag(e, v.axis, c, snapLines(input.segments, v.axis, c, (x) => x.dividerId === v.id));
    events.dragStart(v);
  };

  const pressGrip = (e: PointerEvent<SVGSVGElement>, i: number) => {
    const pw = input.pieceWalls?.[i];
    if (!pw) return;
    capture(e.currentTarget, e.pointerId);
    beginDrag(e, pw.axis, pw.line, snapLines(input.segments, pw.axis, pw.line, () => false));
    const p = toMm(e);
    const hit = p && hitAt(input!, pw.axis === "x" ? { x: pw.line, y: p.y } : { x: p.x, y: pw.line });
    const seam = hit?.kind === "pieceWall" ? hit.seam : null;
    if (seam && drag.current) drag.current.tap = () => events.select(seam);
    events.pieceWallStart(i);
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest?.("[data-piece-wall], [data-div], [data-forced]");
    if (!el || e.button !== 0 || !editable) return;
    e.stopPropagation();
    const grip = el.getAttribute("data-piece-wall");
    if (grip !== null) return pressGrip(e, Number(grip));
    if (el.hasAttribute("data-forced")) return;
    if (el.hasAttribute("data-seam")) {
      const sel = seamTapOf(el);
      if (sel) seamPress.current = { x: e.clientX, y: e.clientY, sel };
      return;
    }
    const v = input.dividers.find((x) => x.id === el.getAttribute("data-div"));
    if (v) pressWall(e, v);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const el = (e.target as Element).closest?.("[data-seam][data-tap]");
    const sel = el ? seamTapOf(el) : null;
    if (!sel || (e.key !== "Enter" && e.key !== " ") || !editable) return;
    e.preventDefault();
    focusSeam.current = sel.id;
    events.select(sel);
  };

  const dragDelta = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return { delta: 0, snapped: false };
    const px = (d.axis === "x" ? 1 : -1) * ((d.axis === "x" ? e.clientX : e.clientY) - d.start);
    if (Math.abs(px) >= DRAG_MM * k && !d.moved) {
      d.moved = true;
      handle?.setDragging(true);
    }
    if (!d.moved) return { delta: 0, snapped: false };
    const out = inlineSnap(d.line, px / k, d.snaps);
    setLive({ axis: d.axis, at: d.line + out.delta, snapped: out.snapped });
    return out;
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const { delta, snapped } = dragDelta(e);
    events.drag(delta, false, snapped);
  };

  const end = (e: PointerEvent<SVGSVGElement>) => {
    if (seamPress.current) {
      const { x, y, sel } = seamPress.current;
      seamPress.current = null;
      if (e.type === "pointerup" && Math.hypot(e.clientX - x, e.clientY - y) < DRAG_MM * k && editable) events.select(sel);
    }
    const d = drag.current;
    if (!d) return;
    const { delta, snapped } = dragDelta(e);
    const tap = d.moved ? undefined : d.tap;
    drag.current = null;
    handle?.setDragging(false);
    setLive(null);
    events.drag(delta, true, snapped);
    if (tap && e.type === "pointerup") tap();
    justDragged.current = true;
  };

  const onClick = (e: MouseEvent<SVGSVGElement>) => {
    if (justDragged.current) {
      justDragged.current = false;
      return;
    }
    if (!editable) return;
    const target = e.target as Element;
    if (target.closest("[data-div], [data-forced], [data-piece-wall]")) return;
    if (target.closest("[data-drawer-wall]")) return events.outerWall();
    const gapId = target.closest("[data-gap]")?.getAttribute("data-gap");
    if (gapId) return events.select({ kind: "gap", id: gapId });
    const cellId = target.closest("[data-cell]")?.getAttribute("data-cell");
    if (!cellId) return events.select(null);
    events.select({ kind: "cell", id: cellId });
  };

  const hoverOutline = hover ? drawn.outlinesOf(hover) : [];
  const shown = highlight ? drawn.marks[highlight] : null;

  return (
    <svg
      ref={svg}
      className={cx(PLAN, !frame.editable && "pointer-events-none")}
      data-plan=""
      width={frame.width}
      height={frame.height}
      viewBox={`0 0 ${frame.width} ${frame.height}`}
      style={{ "--lbl": String(labelOpacity) } as CSSProperties}
      onPointerDownCapture={() => (justDragged.current = false)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={onKeyDown}
      onClick={onClick}
    >
      {layer(drawn.below)}
      <g className="pointer-events-none">{layer(drawn.preview)}</g>
      {layer(drawn.walls)}
      <g className="pointer-events-none">
        {layer(hoverOutline.map((d) => <path d={d} fill="none" stroke={TEAL} strokeWidth={DIV_PX} strokeDasharray="7 5" className="hover-outline" />))}
      </g>
      {layer(drawn.overlays)}
      {layer(snapGuide(drawn.ctx, live))}
      {layer(drawn.hits)}
      {dragTag(drawn.ctx, live)}
      {layer(drawn.above)}
      <g className="pointer-events-none [&_tspan]:fill-accent">
        {shown && (
          <>
            <rect x={0} y={0} width={frame.width} height={frame.height} fill="#fff" opacity={VEIL_OPACITY} />
            {layer(shown)}
          </>
        )}
      </g>
    </svg>
  );
}
