// 2D top view of the tray, the view's lower layer, drawn in plan px (front at
// the bottom; at Top, plan px are screen px). Tap and drag only (#202):
// - a tap selects what is under it: a compartment, a divider or a gap (hatched,
//   nothing printed). Seams never drag (#214); a tap on a seam's line selects it
//   where Join or Merge applies (#224), with a teal hover, and does nothing on any
//   other seam (an auto seam is drawn like any other; dashed only through one
//   compartment's floor). A tap on empty space clears the selection. Walls have
//   wide hit zones, wider still under a finger
// - a divider drags as a whole, whatever is selected, and a selected
//   compartment's printed piece shows a grip on each of its four walls: dragged,
//   that wall pushes or pulls only the pieces it touches (#214); a tap on a grip
//   over a tappable seam selects the seam (#224). Drags snap to
//   in-line walls within 4 mm (a dashed guide), a dark tag shows the line, and
//   start once the press has travelled 2.5 mm, so a plain tap only selects
// - every tile its own piece: a white gap along each seam, each tile walled
//   all round except along a forced floor seam (ticks mark its ends); tile
//   ids; compartments in their colours (one per printed piece, #123), the same on every tile one spans
//   (no tile tints, #100), grey finger notches, bare "H40" custom heights, ruler
//   strips on the front and left edges
// - exploded, the pieces slide apart and everything on a tile moves with it
// - read-only unless the view is at rest at Top (`editable`)
// - reports which legend marks it draws; one kind can be highlighted (teal, the rest veiled)
// Each layer is drawn in planlayers.ts and what a press lands on is planhit.ts's (#274). Here: the
// state, the layers' stacking, and one pointer handler for every hit line, reading its data attributes.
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
  regionOutline,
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

/**
 * What a tap picked (#202): a compartment, a wall (`divider`: a divider or a
 * seam, told apart by its tile seam), a gap (an empty compartment) or a forced
 * floor seam (`forced`, `id` its index among the forced seams). `piece`: a
 * printed piece's compartments, all selected. A divider is selected whole,
 * unless it is cut at a crossing: then `part` is the part tapped, its segments' keys. A seam
 * parting more than two pieces (#259): `stretch` is the stretch tapped between two of them, its segments' keys.
 */
export type Selection = { kind: "cell" | "divider" | "gap" | "forced"; id: string; piece?: readonly string[]; part?: readonly string[]; stretch?: readonly string[] } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  wall: number;
  /** Gap between tiles at a seam, mm: how wide the walls inside a printed piece get (#152). */
  tileGap: number;
  /** Inner sizes after seams (labels). */
  compartments: Compartment[];
  /** Compartments as laid out, before seams shrink them (hit areas, placement); a notched one's floor is its `parts` (#151). */
  raw: Map<string, Rect & { parts?: Rect[] }>;
  /** Each compartment's colour, by id (cellcolors.ts). */
  colors: Map<string, CellColor>;
  dividers: GeneratedDivider[];
  /** Every divider's wall segments, as laid out (#148). */
  segments: WallSegment[];
  forcedSeams: ForcedSeam[];
  /** Where a stepped tile seam runs through a floor (#242): no wall either side, dashed like a forced seam, never picked. */
  floorSeams?: ForcedSeam[];
  /** Tiles to label (and outline when too large); empty for a single tile that fits. */
  tiles: { id: string; x: number; y: number; w: number; d: number; fits: boolean }[];
  selection: Selection;
  /** Dashed split preview: divider centrelines across a compartment. */
  preview: { cell: Rect; axis: Axis; centres: number[] } | null;
  /**
   * The selected compartment's Size rows (#134): the walls that move, each a teal band inside the compartment
   * along it (`side` 0: left / front, 1: right / back), and the other compartments they resize (hatched).
   */
  /** `segments`: a wall of moved segments (#173), by key: only those move. */
  resize?: { moving: { id: string; axis: Axis; side: 0 | 1; segments?: string[] }[]; resized: string[] } | null;
  /** Dividers joined to the selected one across crossings (#181): one wall, teal with it. */
  joined?: readonly string[];
  /** Parts of other walls cut at crossings joined to the selected part (#181), their segments: teal with it. */
  joinedSegments?: readonly WallSegment[];
  /** Merged compartments (#182), by id. */
  merged?: ReadonlySet<string>;
  /** Gaps (#202): empty compartments as laid out, hatched, nothing printed in them. */
  gaps?: readonly (Rect & { id: string })[];
  /**
   * The selected compartment's printed piece's walls (#214), each a grip: its line (mm) across `axis`,
   * from `a` to `b` along it, placed by `probe` (just inside the piece). `on`: the wall its Size row moves, teal.
   */
  pieceWalls?: readonly { axis: Axis; line: number; probe: number; a: number; b: number; on?: boolean }[];
  /**
   * The seams a tap on their line selects (#224), where Join or Merge applies: by divider id, the
   * accessible name of its line ("Select seam A | B"), or of each stretch of it a tap selects (#259).
   * Any other seam's line is inert (#214).
   */
  seamTaps?: ReadonlyMap<string, readonly SeamTapTarget[]>;
}

/** What a tap on a seam's line selects (#224): all of it, or (#259) its `stretch` between two pieces, its segments' keys. */
export interface SeamTapTarget {
  label: string;
  stretch?: readonly string[];
}

/** Where and how the view shows the plan. */
export interface PlanFrame {
  /** The layer's size, px. */
  width: number;
  height: number;
  /** px per mm. */
  k: number;
  /** Plan px of the insert's front-left corner. */
  ox: number;
  oy: number;
  exploded: Exploded;
  editable: boolean;
  /** Compartment labels' opacity (they fade with tilt). */
  labelOpacity: number;
}

export interface PlanEvents {
  select(sel: Selection): void;
  /**
   * A whole wall's drag begins, pressed at `along` mm along it; `drag` calls
   * follow until `done`. A wall cut at a crossing (#181) moves the part pressed.
   */
  dragStart(divider: GeneratedDivider, along: number): void;
  /** A printed piece's wall grip pressed (#214), by its index in `pieceWalls`; `drag` calls follow. */
  pieceWallStart(index: number): void;
  /**
   * The wall moved `deltaMm` along its axis since the drag started;
   * `snapped`: lined up with another wall, exactly, so not snapped to 0.5 mm.
   */
  drag(deltaMm: number, done: boolean, snapped?: boolean): void;
  /** A click on the drawer's own wall: it can't be picked here (#180). */
  outerWall(): void;
}

/** A wall's hit zone (#202): at least this wide, px, and about HIT_MM on the plan. */
const HIT_PX = 20;
/** A tappable seam's hit zone under a finger (#224): at least this wide, px. */
const SEAM_TOUCH_PX = 36;
/** The live position tag while a wall drags (#202), px. */
const TAG_H = 22;

/** Elements that are the drawer: dragging on them edits, never orbits. */
export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], [data-drawer-wall], [data-gap], [data-forced]";

/** Veil over the plan while a legend row is hovered. */
const VEIL_OPACITY = 0.6;

/** `onMarks` hears which legend marks the plan draws, each time its input changes. */
export function createPlan(host: HTMLElement, events: PlanEvents, onMarks: (kinds: MarkKind[]) => void) {
  const svg = s("svg", { class: "plan" });
  host.append(svg);

  let input: PlanInput | undefined;
  let frame: PlanFrame | undefined;
  let k = 1; // px per mm
  /**
   * A wall or edge being dragged: where the press started (px), its line now (mm), and the lines it may snap to.
   * `tap`: run when it ends without moving (#224), a grip over a tappable seam selecting that seam.
   */
  let drag: { start: number; axis: Axis; moved: boolean; line: number; snaps: number[]; tap?: () => void } | null = null;
  /** A press on a tappable seam's line (#224): where it started (px); released close by, it selects the seam. */
  let seamPress: { x: number; y: number; sel: Selection } | null = null;
  /** The dashed guide of an in-line snap, while a drag holds it. */
  let guide: { axis: Axis; at: number } | null = null;
  let justDragged = false;
  /** Called after each draw: the action bar follows the selection on screen (#202). */
  let afterDraw: (() => void) | null = null;
  /** A seam picked from the keyboard (#222): focused once it's drawn selected. */
  let focusSeam: string | null = null;
  function refocusSeam() {
    if (!focusSeam) return;
    const el = svg.querySelector<SVGElement>(`.seam-anchor[data-seam="${focusSeam}"]`);
    if (!el) return;
    focusSeam = null;
    el.focus({ preventScroll: true });
  }
  /** Where the dragged wall stands now (mm), for its tag (#202). */
  let dragAt: number | null = null;
  /** The inspector's split preview. */
  const previewLayer = s("g", { class: "nohit" });
  /** The legend kind highlighted; its marks drawn teal over a veil. */
  let hi: MarkKind | null = null;
  const hiLayer = s("g", { class: "nohit hi" });
  /** Teal copies of each kind's marks, from the last draw. */
  let hiMarks = noMarks();
  /** The printed piece hovered in the strip (its compartments' outer faces, mm), outlined dashed on its walls; a notched one by its region (#152). */
  let hover: (Rect & { region?: readonly Rect[] }) | null = null;
  const hoverLayer = s("g", { class: "nohit" });
  /** A drawer rectangle's outlines on the walls round it, one per tile, from the last draw. */
  let outlinesOf: ((rect: Rect) => string[]) | null = null;
  const paintHover = () =>
    hoverLayer.replaceChildren(
      ...(hover?.region && input && frame
        ? regionOutline(planContext(input, frame, hitPx(), hitPx()), hover.region, { "stroke-dasharray": "7 5", class: "hover-outline" })
        : (hover && outlinesOf ? outlinesOf(hover) : []).map((d) =>
            s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, "stroke-dasharray": "7 5", class: "hover-outline" }),
          )),
    );

  const X = (x: number) => (frame?.ox ?? 0) + x * k;
  const Y = (y: number) => (frame?.oy ?? 0) - y * k;
  const editable = () => !!frame?.editable;
  /** Pointer → insert mm, through the tile under it when apart; null between tiles. */
  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left - (frame?.ox ?? 0)) / k;
    const y = ((frame?.oy ?? 0) - (e.clientY - r.top)) / k;
    return frame ? frame.exploded.unshift(x, y) : { x, y };
  };
  /**
   * The lines a drag on `axis` may snap to (#180): every wall's stretch in line
   * on that axis (a stepped wall's segments where they stand), less `skip`
   * (the segments that move) and the line the drag starts on.
   */
  const snapLines = (axis: Axis, start: number, skip: (seg: WallSegment) => boolean) => {
    const out = new Set<number>();
    for (const seg of input!.segments) {
      if (seg.axis !== axis || skip(seg)) continue;
      const at = segmentLine(seg);
      if (Math.abs(at - start) > 1e-6) out.add(Math.round(at * 1000) / 1000);
    }
    return [...out];
  };
  /** Begin a drag of a wall or edge standing on `line` (mm) across `axis`. */
  const beginDrag = (e: PointerEvent, axis: Axis, line: number, snaps: number[]) => {
    drag = { start: axis === "x" ? e.clientX : e.clientY, axis, moved: false, line, snaps };
    guide = null;
  };

  /** Draws so far: a release redraws only if its drag event drew nothing. */
  let draws = 0;
  /** The plan, its layers (planlayers.ts) stacked bottom first. */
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
    // Placed before the walls, so their height tags keep off the size labels and tile ids (#242).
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

  /** A wall's hit zone, px: about HIT_MM on the plan, never under HIT_PX. */
  function hitPx() {
    return Math.max(HIT_PX, HIT_MM * k);
  }

  /** A tappable seam's hit zone, px (#224): a wall's, and wide enough for a finger on a touch screen. */
  function seamHitPx() {
    return Math.max(hitPx(), matchMedia("(pointer: coarse)").matches ? SEAM_TOUCH_PX : 0);
  }

  /** The in-line snap's guide (#180), while a drag holds it: dashed, right across the insert. */
  function snapGuide(ctx: PlanCtx): SVGElement[] {
    if (!guide) return [];
    const vertical = guide.axis === "x";
    const { at } = guide;
    return ctx
      .lineParts(vertical, at, 0, vertical ? ctx.input.size.d : ctx.input.size.w)
      .map((q) => s("line", { ...ctx.lineAt(vertical, at, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": 1.5, "stroke-dasharray": "6 4", class: "nohit snap-guide" }));
  }

  /** The dark tag with the dragged wall's line (#202), at the middle of the plan's side it moves along. */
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

  /** The highlighted kind's marks, teal over a veil on everything else. */
  function paintHighlight() {
    hiLayer.replaceChildren();
    if (!hi || !frame) return;
    hiLayer.append(s("rect", { x: 0, y: 0, width: frame.width, height: frame.height, fill: "#fff", opacity: VEIL_OPACITY }), ...hiMarks[hi]);
  }

  // ---- interaction -------------------------------------------------------- //

  /** What a tap on seam hit line `el` selects (#224): all of the seam, or (`data-stretch`) its stretch (#259); null on an inert seam. */
  const seamTapOf = (el: Element): Selection => {
    if (!el.classList.contains("tap")) return null;
    const id = el.getAttribute("data-div")!;
    const stretch = el.getAttribute("data-stretch");
    const tap = input?.seamTaps?.get(id)?.find((t) => (t.stretch?.join(" ") ?? null) === stretch);
    return tap ? { kind: "divider", id, ...(tap.stretch ? { stretch: tap.stretch } : {}) } : null;
  };

  /** A press on divider `v`'s wall: it is selected, whole (#180), and a drag that follows moves all of it. */
  const pressWall = (e: PointerEvent, v: GeneratedDivider) => {
    capture(svg, e.pointerId);
    events.select({ kind: "divider", id: v.id });
    const p = toMm(e);
    const c = dividerLine(v);
    beginDrag(e, v.axis, c, snapLines(v.axis, c, (x) => x.dividerId === v.id));
    events.dragStart(v, p ? (v.axis === "x" ? p.y : p.x) : NaN);
  };

  /**
   * A press on grip `i` of the selected compartment's printed piece (#214): its wall drags. On a tappable
   * seam (#224), a tap that doesn't move it selects the seam: what hitAt finds there, at the press's place along the grip.
   */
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

  // One press handler for every hit line, by what it says it is: a piece's wall grip, a wall, a seam's line
  // (it never drags, #214: it is taken, so it selects nothing under it either), or a forced floor seam (inert).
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
  // A tappable seam's line from the keyboard (#222): Enter or Space selects it.
  svg.addEventListener("keydown", (e) => {
    const el = (e.target as Element).closest?.(".seam-hit.tap");
    const sel = el ? seamTapOf(el) : null;
    if (!sel || (e.key !== "Enter" && e.key !== " ") || !editable()) return;
    e.preventDefault();
    // The line goes with the redraw: the focus moves to the seam selected.
    focusSeam = sel.id;
    events.select(sel);
    refocusSeam();
  });

  /**
   * mm moved since the drag started, and whether it lined up with another wall:
   * 0 until the press has travelled DRAG_MM (a click selects only).
   */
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
    // A press on a tappable seam's line (#224): released within a drag's start distance, it selects the seam.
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
    // The guide and the tag go: the release's own render drew without them, else draw once here.
    if (hadGuide && draws === drawn) draw();
    if (tap && e.type === "pointerup") tap();
    // The press captured the pointer, so its click lands on the plan itself: never let it
    // clear the selection.
    justDragged = true;
  };
  // A drag released off the plan gets no click: the next press starts clean.
  svg.addEventListener("pointerdown", () => (justDragged = false), true);
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("click", (e) => {
    // A drag ends with a click on the svg; it must not change the selection.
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

  /** Where the selection is drawn on screen (#202): the action bar floats over it. Null when nothing is. */
  function selectionBox(): DOMRect | null {
    const els = [...svg.querySelectorAll(".sel-anchor")];
    if (!els.length) return null;
    const rs = els.map((el) => el.getBoundingClientRect());
    const l = Math.min(...rs.map((r) => r.left));
    const t = Math.min(...rs.map((r) => r.top));
    return new DOMRect(l, t, Math.max(...rs.map((r) => r.right)) - l, Math.max(...rs.map((r) => r.bottom)) - t);
  }

  return {
    /** Show nothing (a design with no layout to draw). */
    clear() {
      input = undefined;
      svg.replaceChildren();
      onMarks([]);
    },
    selectionBox,
    /** Run `fn` after every draw. */
    setAfterDraw(fn: (() => void) | null) {
      afterDraw = fn;
    },
    /** A wall is being dragged (the action bar hides). */
    dragging: () => !!drag?.moved,
    render(next: PlanInput) {
      input = next;
      draw();
      onMarks(planMarks(next));
    },
    /** Outline the printed piece hovered in the strip on its walls (null: none). Drawing only. */
    setHover(rect: (Rect & { region?: readonly Rect[] }) | null) {
      hover = rect;
      paintHover();
    },
    /** Light one legend kind's marks (null: none). Drawing only: no state, no undo. */
    setHighlight(kind: MarkKind | null) {
      hi = kind;
      paintHighlight();
    },
    /**
     * Where the view puts the plan. Redraws only when its geometry or editability changes, and
     * `redraw` (false: a render follows at once, with the input the new frame is for).
     */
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
