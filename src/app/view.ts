import { GAP_MAX, GAP_STEP, clampGap, gapFromDrag, labelOpacity, planMatrix, planOrigin, project, unproject, viewCentreZ, type Camera, type Vec3 } from "./camera.js";
import { mm } from "./format.js";
import type { MarkKind } from "./legend.js";
import { EXPLODE_MM, explodeLayout, type Exploded } from "./pieces.js";
import { DRAWER_SELECTOR, STRIP_GAP, STRIP_PX, type PlanFrame } from "./plan.js";
import { createStore, type Store } from "./store.js";
import { selectionChange, type PreviewSelection, type PreviewShape, type PreviewTile } from "./preview.js";
import { EMPTY_MODEL, createPreviewStore } from "./components/Preview3D/Preview3D.js";
import { createViewState } from "./viewstate.js";
import type { Rect } from "../core/index.js";
import type { ColoredCell } from "./cellcolors.js";
import { onFloor } from "./floorshape.js";
import { clampZoom, snapZoom, wheelZoom } from "./zoom.js";

export interface ViewModel {
  size: { w: number; d: number; h: number };
  tileGap: number;
  shape: PreviewShape;
  tiles: PreviewTile[];
  cells: ColoredCell[];
}

export interface CellHighlight {
  selected: { rect: Rect; name: string } | null;
  hover: { rect: Rect; raw: Rect } | null;
}

const EXPLODE_ZOOM_OUT = 0.15;
const TAB_OUT = 37;
const CTL_R = 16;
const PANELS_BOTTOM = 60;
const PAD = { l: 52, r: 100, t: PANELS_BOTTOM + Math.ceil(TAB_OUT / Math.SQRT2) + CTL_R + 8, b: 52 };

/** What floats over the view and keeps the wheel and pinch to itself (`.lv-over`: the top bar's panels, until they take the attribute). */
const OVER_ONLY = "[data-lv-over], .lv-over";
/** That and the view's own controls and Legend, which keep presses to themselves too. */
const OVER = `[data-lv-ctl], ${OVER_ONLY}`;

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d;

const footprints = (m: ViewModel) => m.tiles.map((t) => ({ id: t.id, ...t.footprint }));

export interface ViewEvents {
  pickCell(id: string | null): void;
}

/** What the view tells the plan: the frame it's drawn at, and what is shown over it from elsewhere. */
export interface PlanView {
  frame: PlanFrame | undefined;
  /** The size labels fade as the view tilts. */
  labelOpacity: number;
  /** A compartment under the pointer in the tiles bar. */
  hover: Rect | null;
  /** The Legend row under the pointer. */
  highlight: MarkKind | null;
  /** Bumped to draw the plan again when what it shows changed outside the stores (a tap on a wall, no drag). */
  rev: number;
}

const sameFrame = (a: PlanFrame, b: PlanFrame) =>
  a.width === b.width && a.height === b.height && a.k === b.k && a.ox === b.ox && a.oy === b.oy && a.exploded === b.exploded && a.editable === b.editable;


type Pt = readonly [number, number];

/** A compartment's outline on the floor in 3D (the selected one, or the one under the pointer), and its name over the selected one. */
export interface HighlightMarks {
  outlines: { points: string; kind: "sel" | "hover"; opacity: number }[];
  name: { x: number; y: number; w: number; text: string; opacity: number } | null;
}

/** What the view draws over the plan and the model, worked out each frame; `LiveView` draws it. */
export interface ViewOverlay {
  /** A design is shown: its controls and marks are drawn. */
  on: boolean;
  /** The plan layer's CSS transform, `""` when flat. */
  planTransform: string;
  /** How much of the 3D model shows, 0 in plan. */
  opacity: number;
  /** Where the plan/3D tab sits; the explode chip is beside it. */
  tab: Pt;
  is3d: boolean;
  multi: boolean;
  exploded: boolean;
  /** The gap handle in 3D, with the dashed line up to the plan and the height strip. */
  gap: { at: Pt; mm: number; line: [Pt, Pt]; strip: { points: string; transform: string; label: string } } | null;
  highlight: HighlightMarks;
  zoomed: boolean;
}

const OFF: ViewOverlay = {
  on: false,
  planTransform: "",
  opacity: 0,
  tab: [0, 0],
  is3d: false,
  multi: false,
  exploded: false,
  gap: null,
  highlight: { outlines: [], name: null },
  zoomed: false,
};

/** Captures the pointer on `el`; a play's synthetic pointers can't be captured, and their moves still arrive. */
export function capture(el: Element, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // not a real pointer
  }
}

export type View = ReturnType<typeof createView>;

/**
 * The live view: the plan, tilting into the 3D model, with its zoom, orbit, explode and gap.
 * `LiveView` draws it from `overlay` and gives it its element with `attach`.
 */
export function createView(events: ViewEvents) {
  let host: HTMLElement | null = null;
  const overlay = createStore<ViewOverlay>(OFF);
  const legend = createStore<{ marks: MarkKind[] }>({ marks: [] });
  const planView: Store<PlanView> = createStore<PlanView>({ frame: undefined, labelOpacity: 1, hover: null, highlight: null, rev: 0 });
  const highlightKind = (kind: MarkKind | null) => planView.set({ highlight: kind });
  const planMarks = (kinds: MarkKind[]) => {
    if (kinds.join() !== legend.get().marks.join()) legend.set({ marks: kinds });
  };
  const preview = createPreviewStore();
  const state = createViewState();

  let model: ViewModel | null = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let exploded: { dist: number; layout: Exploded } | null = null;
  let cam: Camera | null = null;
  let highlight: CellHighlight = { selected: null, hover: null };

  const multi = () => !!model && model.tiles.length > 1;

  function explodedNow(): Exploded {
    const m = model!;
    const dist = multi() ? EXPLODE_MM * state.explodeT : 0;
    if (!exploded || exploded.dist !== dist) {
      exploded = { dist, layout: explodeLayout(footprints(m), m.size, m.tileGap, dist) };
    }
    return exploded.layout;
  }

  let apartCache: { model: ViewModel; bounds: Exploded["bounds"] } | null = null;
  function apartBounds() {
    const m = model!;
    if (apartCache?.model !== m) {
      apartCache = { model: m, bounds: explodeLayout(footprints(m), m.size, m.tileGap, EXPLODE_MM).bounds };
    }
    return apartCache.bounds;
  }

  function update() {
    const W = host?.clientWidth ?? 0;
    const H = host?.clientHeight ?? 0;
    if (!model || !W || !H) return;
    const { w, d, h: height } = model.size;
    const fitTo = (fw: number, fd: number) => Math.max(Math.min((W - PAD.l - PAD.r) / fw, (H - PAD.t - PAD.b) / fd), 0.05);
    const fit = fitTo(w, d);
    let apart = 1;
    if (multi()) {
      const b = apartBounds();
      apart = Math.min(1 - EXPLODE_ZOOM_OUT, fitTo(b.x1 - b.x0, b.y1 - b.y0) / fit);
    }
    const k = fit * zoom * (1 - (1 - apart) * state.explodeT);
    const screen: [number, number] = [PAD.l + (W - PAD.l - PAD.r) / 2 + pan.x, PAD.t + (H - PAD.t - PAD.b) / 2 + pan.y];
    const gap = state.gap;
    cam = { yaw: state.yaw, pitch: state.pitch, k, centre: [w / 2, d / 2, viewCentreZ(height, gap)], screen };
    const ex = explodedNow();
    const nowEditable = state.editable();

    const { ox, oy } = planOrigin(cam);
    const was = planView.get().frame;
    const frame: PlanFrame = { width: W, height: H, k, ox, oy, exploded: ex, editable: nowEditable };
    planView.set({ frame: was && sameFrame(was, frame) ? was : frame, labelOpacity: labelOpacity(state.pitch) });
    const m = planMatrix(cam, -gap);
    const identity = Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) + Math.abs(m[4]) + Math.abs(m[5]) < 1e-6;

    const opacity = state.opacity3d();
    preview.set({ frame: { cam, width: W, height: H, offsets: new Map(ex.tiles.map((t) => [t.id, [t.dx, t.dy]])), opacity } });

    const b = ex.bounds;
    const P = (p: Vec3) => project(cam!, p);
    const corner = P([b.x1, b.y1, -gap]);
    const diag = P([b.x1 + 1, b.y1 + 1, -gap]);
    const len = Math.hypot(diag[0] - corner[0], diag[1] - corner[1]) || 1;
    const is3d = state.mode === "3d";
    let gapMarks: ViewOverlay["gap"] = null;
    if (is3d) {
      const front = P([w / 2, b.y0, -gap]);
      const above = P([w / 2, b.y0, 0]);
      gapMarks = { at: front, mm: gap, line: [above, front], strip: heightStrip(ex, height) };
    }
    overlay.set({
      on: true,
      planTransform: identity ? "" : `matrix(${m.join(",")})`,
      opacity,
      tab: [corner[0] + ((diag[0] - corner[0]) / len) * TAB_OUT, corner[1] + ((diag[1] - corner[1]) / len) * TAB_OUT],
      is3d,
      multi: multi(),
      exploded: state.exploded,
      gap: gapMarks,
      highlight: highlightMarks(ex, opacity),
      zoomed: zoom !== 1,
    });
  }

  function highlightMarks(ex: Exploded, nameOpacity: number): HighlightMarks {
    const z = model!.shape.floor;
    const out: HighlightMarks = { outlines: [], name: null };
    const outline = (r: Rect, kind: "sel" | "hover") => {
      for (const p of ex.pieces(r)) {
        const corners: Vec3[] = [
          [p.x + p.dx, p.y + p.dy, z],
          [p.x + p.w + p.dx, p.y + p.dy, z],
          [p.x + p.w + p.dx, p.y + p.d + p.dy, z],
          [p.x + p.dx, p.y + p.d + p.dy, z],
        ];
        out.outlines.push({ points: corners.map((c) => project(cam!, c).join(",")).join(" "), kind, opacity: nameOpacity });
      }
    };
    const { selected, hover } = highlight;
    if (hover && nameOpacity && !(selected && sameRect(hover.rect, selected.rect))) outline(hover.rect, "hover");
    if (selected && nameOpacity) {
      outline(selected.rect, "sel");
      const r = selected.rect;
      const [dx, dy] = ex.offsetAt(r.x + r.w / 2, r.y + r.d / 2);
      const [cx, cy] = project(cam!, [r.x + r.w / 2 + dx, r.y + r.d / 2 + dy, z]);
      out.name = { x: cx, y: cy, w: selected.name.length * 8 + 14, text: selected.name, opacity: nameOpacity };
    }
    return out;
  }

  function heightStrip(ex: Exploded, height: number) {
    const { w } = model!.size;
    const [dx, dy] = ex.offsetAt(w - 1e-3, 1e-3);
    const k = cam!.k;
    const corner = [w + dx, dy];
    const p = (out: number, z: number) => project(cam!, [corner[0] + out / k, corner[1], z]);
    const quad = [p(STRIP_GAP, 0), p(STRIP_GAP, height), p(STRIP_GAP + STRIP_PX, height), p(STRIP_GAP + STRIP_PX, 0)];
    const o = p(STRIP_GAP + STRIP_PX / 2, height / 2);
    const along = (a: Vec3) => {
      const q = project(cam!, [corner[0] + a[0], corner[1] + a[1], height / 2 + a[2]]);
      const c = project(cam!, [corner[0], corner[1], height / 2]);
      return [(q[0] - c[0]) / k, (q[1] - c[1]) / k];
    };
    let reading = along([0, 0, 1]);
    let lines = along([1, 0, 0]);
    if (reading[0] * lines[1] - reading[1] * lines[0] < 0) lines = [-lines[0], -lines[1]];
    if (reading[0] < -1e-3 || (Math.abs(reading[0]) <= 1e-3 && reading[1] > 0)) {
      reading = [-reading[0], -reading[1]];
      lines = [-lines[0], -lines[1]];
    }
    const matrix = [reading[0], reading[1], lines[0], lines[1], o[0], o[1]];
    return { points: quad.map((q) => q.join(",")).join(" "), transform: `matrix(${matrix.join(",")})`, label: `${mm(height)} mm` };
  }

  let raf = 0;
  function loop(now: number) {
    raf = 0;
    const running = state.tick(now);
    update();
    if (running) raf = requestAnimationFrame(loop);
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(loop);
  };

  let pinch0: number | null = null;
  type Gesture = Event & { scale: number; clientX: number; clientY: number };

  function zoomAbout(next: number, clientX: number, clientY: number) {
    if (!cam || !host || next === zoom) return;
    const r = host.getBoundingClientRect();
    const px = clientX - r.left;
    const py = clientY - r.top;
    const f = next / zoom;
    pan = { x: px - (px - cam.screen[0]) * f - (cam.screen[0] - pan.x), y: py - (py - cam.screen[1]) * f - (cam.screen[1] - pan.y) };
    const prev = zoom;
    zoom = next;
    if (pinch0 === null && snapZoom(prev, zoom) === 1) resetZoom();
    update();
  }
  function resetZoom() {
    zoom = 1;
    pan = { x: 0, y: 0 };
  }

  let orbiting: number | null = null;
  let clickable = false;
  const endOrbit = (e: PointerEvent) => {
    if (orbiting !== e.pointerId) return;
    orbiting = null;
    state.orbitEnd(performance.now());
    kick();
  };
  /**
   * Orbit and a tap on the model, for `LiveView`'s own handlers: they hear a press after the plan's,
   * which keeps a press on a wall or grip to itself.
   */
  const hostEvents = {
    pointerDown(e: PointerEvent) {
      clickable = false;
      const target = e.target as Element;
      // React also brings presses in a menu portaled out of the view (the name menu): not the view's.
      if (e.button !== 0 || !model || !host?.contains(target)) return;
      if (target.closest(OVER)) return;
      if (state.editable() && target.closest(DRAWER_SELECTOR)) return;
      state.orbitStart(e.clientX, e.clientY);
      orbiting = e.pointerId;
      clickable = state.mode === "3d";
    },
    pointerMove(e: PointerEvent) {
      if (orbiting !== e.pointerId || !host) return;
      if (!state.orbitMove(e.clientX, e.clientY)) return;
      clickable = false;
      if (!host.hasPointerCapture(e.pointerId)) capture(host, e.pointerId);
      update();
    },
    pointerUp: endOrbit,
    pointerCancel: endOrbit,
    click(e: MouseEvent) {
      if (!clickable || !model || !cam || !host?.contains(e.target as Node)) return;
      clickable = false;
      const r = host.getBoundingClientRect();
      const p = unproject(cam, [e.clientX - r.left, e.clientY - r.top], model.shape.floor);
      const at = p && explodedNow().unshift(p[0], p[1]);
      const cell = at && model.cells.find((c) => onFloor(c, at.x, at.y));
      events.pickCell(cell ? cell.id : null);
    },
  };

  /** Wheel and pinch zoom on `el`, the view's element, and its size; returns what stops them. */
  function attach(el: HTMLElement): () => void {
    host = el;
    const ac = new AbortController();
    el.addEventListener(
      "wheel",
      (e) => {
        if (!cam || (e.target as Element).closest(OVER_ONLY)) return;
        e.preventDefault();
        if (e.ctrlKey && pinch0 !== null) return;
        zoomAbout(wheelZoom(zoom, e.deltaY, e.ctrlKey), e.clientX, e.clientY);
      },
      { passive: false, signal: ac.signal },
    );
    el.addEventListener(
      "gesturestart",
      (e) => {
        if (!cam || (e.target as Element).closest(OVER_ONLY)) return;
        e.preventDefault();
        pinch0 = zoom;
      },
      { signal: ac.signal },
    );
    window.addEventListener(
      "gesturechange",
      (e) => {
        if (pinch0 === null) return;
        e.preventDefault();
        const g = e as Gesture;
        zoomAbout(clampZoom(pinch0 * g.scale), g.clientX, g.clientY);
      },
      { signal: ac.signal },
    );
    window.addEventListener(
      "gestureend",
      (e) => {
        if (pinch0 === null) return;
        e.preventDefault();
        if (snapZoom(pinch0, zoom) === 1) resetZoom();
        pinch0 = null;
        update();
      },
      { signal: ac.signal },
    );

    const resized = new ResizeObserver(() => update());
    resized.observe(el);
    return () => {
      ac.abort();
      resized.disconnect();
      if (host === el) host = null;
    };
  }

  let gapDrag: { y: number; gap0: number } | null = null;

  return {
    attach,
    /** The view's element, once `LiveView` attached it. */
    host: () => host,
    hostEvents,
    /** What `LiveView` draws over the plan and the model. */
    overlay,
    /** The 3D model's store, for `Preview3D`. */
    preview,
    /** The marks the plan shows, for the Legend, and the row under its pointer. */
    legend: { store: legend, highlight: highlightKind },
    /** The view's buttons: the plan/3D tab, the explode chip, reset zoom and the gap handle. */
    controls: {
      toggleMode() {
        state.toggleMode(performance.now());
        kick();
      },
      toggleExplode() {
        state.toggleExplode(performance.now());
        kick();
      },
      resetZoom() {
        resetZoom();
        update();
      },
      gapDown(e: PointerEvent, handle: Element) {
        if (e.button !== 0) return;
        gapDrag = { y: e.clientY, gap0: state.gap };
        capture(handle, e.pointerId);
      },
      gapMove(e: PointerEvent) {
        if (!gapDrag || !cam) return;
        const next = gapFromDrag(gapDrag.gap0, e.clientY - gapDrag.y, cam.k, state.pitch);
        if (next !== state.gap) {
          state.gap = next;
          update();
        }
      },
      gapEnd() {
        gapDrag = null;
      },
      gapKey(e: KeyboardEvent) {
        const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? GAP_STEP : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -GAP_STEP : 0;
        if (!step) return;
        e.preventDefault();
        state.gap = clampGap(state.gap + step);
        update();
      },
    },
    /** What the view tells the plan. */
    plan: {
      view: planView,
      marks: planMarks,
      /** Draws the plan again: what it shows changed outside the stores. */
      redraw: () => planView.set((v) => ({ rev: v.rev + 1 })),
    },
    setModel(next: ViewModel, meshes = true) {
      model = next;
      exploded = null;
      preview.batch(() => {
        if (meshes) preview.set({ model: { tiles: next.tiles, shape: next.shape, cells: next.cells } });
        update();
      });
    },
    setSelection(next: PreviewSelection) {
      const was = preview.get().selection;
      const { divider, cell } = selectionChange(was, next);
      if (!divider && !cell && next.cellId === was.cellId) return;
      preview.batch(() => {
        preview.set({ selection: next });
        if (divider || cell) update();
      });
    },
    setHighlight(next: CellHighlight) {
      highlight = next;
      const { selected, hover } = next;
      planView.set({ hover: hover && !(selected && sameRect(hover.rect, selected.rect)) ? hover.raw : null });
      update();
    },
    clearModel() {
      model = null;
      cam = null;
      exploded = null;
      preview.set({ model: EMPTY_MODEL, frame: null });
      planView.set({ frame: undefined });
      overlay.set((o) => ({ ...OFF, planTransform: o.planTransform }));
    },
    editable: () => state.editable(),
    resetZoom() {
      resetZoom();
      update();
    },
  };
}
