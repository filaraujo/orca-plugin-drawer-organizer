import type { Axis, Compartment, GeneratedDivider, Rect, WallSegment } from "../core/index.js";
import { capture, s } from "./dom.js";
import { mm } from "./format.js";
import { planMarks, type MarkKind } from "./legend.js";
import type { CellColor } from "./cellcolors.js";
import { TEAL } from "./modelface.js";
import type { Exploded } from "./pieces.js";
import { DRAG_MM, inlineSnap } from "./wallpick.js";
import type { ForcedSeam } from "./tileshape.js";
import { HIT_MM, dividerLine, hitAt } from "./planhit.js";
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
  noMarks,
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
  type PlanCtx,
} from "./planlayers.js";

export { STRIP_GAP, STRIP_PX, TILE_ID_INSET, cellSelected, gapBox, selectedCells, sizeLabelAt } from "./planlayers.js";
export { hitAt, type Hit } from "./planhit.js";

export type Selection = { kind: "cell" | "divider" | "gap" | "forced"; id: string; piece?: readonly string[]; stretch?: readonly string[] } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  wall: number;
  tileGap: number;
  compartments: Compartment[];
  raw: Map<string, Rect>;
  colors: Map<string, CellColor>;
  dividers: GeneratedDivider[];
  segments: WallSegment[];
  forcedSeams: ForcedSeam[];
  tiles: { id: string; x: number; y: number; w: number; d: number; fits: boolean }[];
  selection: Selection;
  preview: { cell: Rect; axis: Axis; centres: number[] } | null;
  resize?: { moving: { id: string; axis: Axis; side: 0 | 1 }[]; resized: string[] } | null;
  gaps?: readonly (Rect & { id: string })[];
  pieceWalls?: readonly { axis: Axis; line: number; probe: number; a: number; b: number; on?: boolean }[];
  seamTaps?: ReadonlyMap<string, readonly SeamTapTarget[]>;
}

export interface SeamTapTarget {
  label: string;
  stretch?: readonly string[];
}

export interface PlanFrame {
  width: number;
  height: number;
  k: number;
  ox: number;
  oy: number;
  exploded: Exploded;
  editable: boolean;
  labelOpacity: number;
}

export interface PlanEvents {
  select(sel: Selection): void;
  dragStart(divider: GeneratedDivider): void;
  pieceWallStart(index: number): void;
  drag(deltaMm: number, done: boolean, snapped?: boolean): void;
  outerWall(): void;
}

const HIT_PX = 20;
const SEAM_TOUCH_PX = 36;
const TAG_H = 22;

export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], [data-drawer-wall], [data-gap], [data-forced]";

const VEIL_OPACITY = 0.6;

export function createPlan(host: HTMLElement, events: PlanEvents, onMarks: (kinds: MarkKind[]) => void) {
  const svg = s("svg", { class: "plan" });
  host.append(svg);

  let input: PlanInput | undefined;
  let frame: PlanFrame | undefined;
  let k = 1;
  let drag: { start: number; axis: Axis; moved: boolean; line: number; snaps: number[]; tap?: () => void } | null = null;
  let seamPress: { x: number; y: number; sel: Selection } | null = null;
  let guide: { axis: Axis; at: number } | null = null;
  let justDragged = false;
  let afterDraw: (() => void) | null = null;
  let focusSeam: string | null = null;
  function refocusSeam() {
    if (!focusSeam) return;
    const el = svg.querySelector<SVGElement>(`.seam-anchor[data-seam="${focusSeam}"]`);
    if (!el) return;
    focusSeam = null;
    el.focus({ preventScroll: true });
  }
  let dragAt: number | null = null;
  const previewLayer = s("g", { class: "nohit" });
  let hi: MarkKind | null = null;
  const hiLayer = s("g", { class: "nohit hi" });
  let hiMarks = noMarks();
  let hover: Rect | null = null;
  const hoverLayer = s("g", { class: "nohit" });
  let outlinesOf: ((rect: Rect) => string[]) | null = null;
  const paintHover = () =>
    hoverLayer.replaceChildren(
      ...(hover && outlinesOf ? outlinesOf(hover) : []).map((d) =>
        s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, "stroke-dasharray": "7 5", class: "hover-outline" }),
      ),
    );

  const X = (x: number) => (frame?.ox ?? 0) + x * k;
  const Y = (y: number) => (frame?.oy ?? 0) - y * k;
  const editable = () => !!frame?.editable;
  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left - (frame?.ox ?? 0)) / k;
    const y = ((frame?.oy ?? 0) - (e.clientY - r.top)) / k;
    return frame ? frame.exploded.unshift(x, y) : { x, y };
  };
  const snapLines = (axis: Axis, start: number, skip: (seg: WallSegment) => boolean) => {
    const out = new Set<number>();
    for (const seg of input!.segments) {
      if (seg.axis !== axis || skip(seg)) continue;
      const at = segmentLine(seg);
      if (Math.abs(at - start) > 1e-6) out.add(Math.round(at * 1000) / 1000);
    }
    return [...out];
  };
  const beginDrag = (e: PointerEvent, axis: Axis, line: number, snaps: number[]) => {
    drag = { start: axis === "x" ? e.clientX : e.clientY, axis, moved: false, line, snaps };
    guide = null;
  };

  let draws = 0;
  function draw() {
    draws++;
    if (!input || !frame) return;
    k = frame.k;
    svg.setAttribute("width", String(frame.width));
    svg.setAttribute("height", String(frame.height));
    svg.setAttribute("viewBox", `0 0 ${frame.width} ${frame.height}`);
    svg.classList.toggle("locked", !frame.editable);
    svg.style.setProperty("--lbl", String(frame.labelOpacity));
    const ctx = planContext(input, frame, hitPx(), seamHitPx());
    hiMarks = ctx.hi;
    const gaps = gapsLayer(ctx);
    const tileIds = tileIdsLayer(ctx);
    previewLayer.replaceChildren(...previewLines(ctx));
    const labels = sizeLabels(ctx);
    const dividers = dividersLayer(ctx, tagRoom(labels, tileIds.boxes));
    const grips = pieceWallsLayer(ctx);
    const seams = seamsLayer(ctx);
    const floorSeams = floorSeamsLayer(ctx);
    outlinesOf = wallOutlinesOf(ctx);
    paintHover();
    svg.replaceChildren(
      ...groundLayer(ctx),
      ...floorsLayer(ctx),
      ...gaps.defs,
      ...tileIds.ids,
      ...cellHitsLayer(ctx),
      ...gaps.areas,
      previewLayer,
      ...dividers.walls,
      ...seams.under,
      ...floorSeams.ticks,
      ...selectionOutline(ctx, outlinesOf),
      hoverLayer,
      ...seams.drawerHits,
      ...tileIds.outlines,
      ...dividers.overlays,
      ...grips.overlays,
      ...floorSeams.overlays,
      ...snapGuide(ctx),
      ...dividers.tags,
      ...floorSeams.hits,
      ...dividers.hits,
      ...grips.hits,
      ...dragTag(),
      ...labelsLayer(ctx, labels),
      ...gapSelection(ctx),
      ...rulers(ctx),
      hiLayer,
    );
    paintHighlight();
    refocusSeam();
    afterDraw?.();
  }

  function hitPx() {
    return Math.max(HIT_PX, HIT_MM * k);
  }

  function seamHitPx() {
    return Math.max(hitPx(), matchMedia("(pointer: coarse)").matches ? SEAM_TOUCH_PX : 0);
  }

  function snapGuide(ctx: PlanCtx): SVGElement[] {
    if (!guide) return [];
    const vertical = guide.axis === "x";
    const { at } = guide;
    return ctx
      .lineParts(vertical, at, 0, vertical ? ctx.input.size.d : ctx.input.size.w)
      .map((q) => s("line", { ...ctx.lineAt(vertical, at, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": 1.5, "stroke-dasharray": "6 4", class: "nohit snap-guide" }));
  }

  function dragTag(): SVGElement[] {
    if (!drag?.moved || dragAt === null || !input) return [];
    const vertical = drag.axis === "x";
    const text = mm(dragAt);
    const w = text.length * 7.5 + 16;
    const x = vertical ? X(dragAt) : X(input.size.w) + 6 - w - 6;
    const y = vertical ? Y(input.size.d) - TAG_H - 6 : Y(dragAt) - TAG_H / 2;
    const left = vertical ? x - w / 2 : x;
    return [
      s(
        "g",
        { class: "nohit drag-tag" },
        s("rect", { x: left, y, width: w, height: TAG_H, rx: 6, fill: "#15191E" }),
        s("text", { x: left + w / 2, y: y + TAG_H / 2 + 4, "text-anchor": "middle", fill: "#fff" }, text),
      ),
    ];
  }

  function paintHighlight() {
    hiLayer.replaceChildren();
    if (!hi || !frame) return;
    hiLayer.append(s("rect", { x: 0, y: 0, width: frame.width, height: frame.height, fill: "#fff", opacity: VEIL_OPACITY }), ...hiMarks[hi]);
  }

  const seamTapOf = (el: Element): Selection => {
    if (!el.classList.contains("tap")) return null;
    const id = el.getAttribute("data-div")!;
    const stretch = el.getAttribute("data-stretch");
    const tap = input?.seamTaps?.get(id)?.find((t) => (t.stretch?.join(" ") ?? null) === stretch);
    return tap ? { kind: "divider", id, ...(tap.stretch ? { stretch: tap.stretch } : {}) } : null;
  };

  const pressWall = (e: PointerEvent, v: GeneratedDivider) => {
    capture(svg, e.pointerId);
    events.select({ kind: "divider", id: v.id });
    const c = dividerLine(v);
    beginDrag(e, v.axis, c, snapLines(v.axis, c, (x) => x.dividerId === v.id));
    events.dragStart(v);
  };

  const pressGrip = (e: PointerEvent, i: number) => {
    const pw = input!.pieceWalls?.[i];
    if (!pw) return;
    capture(svg, e.pointerId);
    beginDrag(e, pw.axis, pw.line, snapLines(pw.axis, pw.line, () => false));
    const p = toMm(e);
    const hit = p && hitAt(input!, pw.axis === "x" ? { x: pw.line, y: p.y } : { x: p.x, y: pw.line });
    const seam = hit?.kind === "pieceWall" ? hit.seam : null;
    if (seam && drag) drag.tap = () => events.select(seam);
    events.pieceWallStart(i);
  };

  svg.addEventListener("pointerdown", (e) => {
    const el = (e.target as Element).closest?.("[data-piece-wall], [data-div], [data-forced]");
    if (!el || !input || e.button !== 0 || !editable()) return;
    e.stopPropagation();
    const grip = el.getAttribute("data-piece-wall");
    if (grip !== null) return pressGrip(e, Number(grip));
    if (el.hasAttribute("data-forced")) return;
    if (el.classList.contains("seam-hit")) {
      const sel = seamTapOf(el);
      if (sel) seamPress = { x: e.clientX, y: e.clientY, sel };
      return;
    }
    const v = input.dividers.find((x) => x.id === el.getAttribute("data-div"));
    if (v) pressWall(e, v);
  });
  svg.addEventListener("keydown", (e) => {
    const el = (e.target as Element).closest?.(".seam-hit.tap");
    const sel = el ? seamTapOf(el) : null;
    if (!sel || (e.key !== "Enter" && e.key !== " ") || !editable()) return;
    e.preventDefault();
    focusSeam = sel.id;
    events.select(sel);
    refocusSeam();
  });

  const dragDelta = (e: PointerEvent) => {
    if (!drag) return { delta: 0, snapped: false };
    const px = (drag.axis === "x" ? 1 : -1) * ((drag.axis === "x" ? e.clientX : e.clientY) - drag.start);
    if (Math.abs(px) >= DRAG_MM * k && !drag.moved) drag.moved = true;
    if (!drag.moved) return { delta: 0, snapped: false };
    const out = inlineSnap(drag.line, px / k, drag.snaps);
    guide = out.snapped ? { axis: drag.axis, at: drag.line + out.delta } : null;
    dragAt = drag.line + out.delta;
    return out;
  };
  svg.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { delta, snapped } = dragDelta(e);
    events.drag(delta, false, snapped);
  });
  const end = (e: PointerEvent) => {
    if (seamPress) {
      const { x, y, sel } = seamPress;
      seamPress = null;
      if (e.type === "pointerup" && Math.hypot(e.clientX - x, e.clientY - y) < DRAG_MM * k && editable()) events.select(sel);
    }
    if (!drag) return;
    const { delta, snapped } = dragDelta(e);
    const tap = drag.moved ? undefined : drag.tap;
    drag = null;
    const hadGuide = !!guide || dragAt !== null;
    guide = null;
    dragAt = null;
    const drawn = draws;
    events.drag(delta, true, snapped);
    if (hadGuide && draws === drawn) draw();
    if (tap && e.type === "pointerup") tap();
    justDragged = true;
  };
  svg.addEventListener("pointerdown", () => (justDragged = false), true);
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("click", (e) => {
    if (justDragged) {
      justDragged = false;
      return;
    }
    if (!editable()) return;
    const target = e.target as Element;
    if (target.closest("[data-div], [data-forced], [data-piece-wall]")) return;
    if (target.closest("[data-drawer-wall]")) return events.outerWall();
    const gapId = target.closest("[data-gap]")?.getAttribute("data-gap");
    if (gapId) return events.select({ kind: "gap", id: gapId });
    const cellId = target.closest("[data-cell]")?.getAttribute("data-cell");
    if (!cellId) return events.select(null);
    events.select({ kind: "cell", id: cellId });
  });

  function selectionBox(): DOMRect | null {
    const els = [...svg.querySelectorAll(".sel-anchor")];
    if (!els.length) return null;
    const rs = els.map((el) => el.getBoundingClientRect());
    const l = Math.min(...rs.map((r) => r.left));
    const t = Math.min(...rs.map((r) => r.top));
    return new DOMRect(l, t, Math.max(...rs.map((r) => r.right)) - l, Math.max(...rs.map((r) => r.bottom)) - t);
  }

  return {
    clear() {
      input = undefined;
      svg.replaceChildren();
      onMarks([]);
    },
    selectionBox,
    setAfterDraw(fn: (() => void) | null) {
      afterDraw = fn;
    },
    dragging: () => !!drag?.moved,
    render(next: PlanInput) {
      input = next;
      draw();
      onMarks(planMarks(next));
    },
    setHover(rect: Rect | null) {
      hover = rect;
      paintHover();
    },
    setHighlight(kind: MarkKind | null) {
      hi = kind;
      paintHighlight();
    },
    setFrame(next: PlanFrame, redraw = true) {
      const was = frame;
      frame = next;
      const same =
        was &&
        was.width === next.width &&
        was.height === next.height &&
        was.k === next.k &&
        was.ox === next.ox &&
        was.oy === next.oy &&
        was.exploded === next.exploded &&
        was.editable === next.editable;
      if (!same) {
        if (redraw) draw();
      } else if (was.labelOpacity !== next.labelOpacity) svg.style.setProperty("--lbl", String(next.labelOpacity));
    },
  };
}
