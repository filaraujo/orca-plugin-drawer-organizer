import { GAP_MAX, GAP_STEP, clampGap, gapFromDrag, labelOpacity, planMatrix, planOrigin, project, unproject, viewCentreZ, type Camera, type Vec3 } from "./camera.js";
import { createElement } from "react";
import { createPortal } from "react-dom";
import { capture, h, icon, s } from "./dom.js";
import { Legend } from "./components/Legend/Legend.js";
import { mm } from "./format.js";
import type { MarkKind } from "./legend.js";
import { EXPLODE_MM, explodeLayout, type Exploded } from "./pieces.js";
import { DRAWER_SELECTOR, STRIP_GAP, STRIP_PX, type PlanFrame } from "./plan.js";
import { createStore, useStore, type Store } from "./store.js";
import { selectionChange, type PreviewSelection, type PreviewShape, type PreviewTile } from "./preview.js";
import { EMPTY_MODEL, Preview3D, createPreviewStore } from "./components/Preview3D/Preview3D.js";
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
const CHIP_RIGHT = 40;
const CTL_R = 16;
const PANELS_BOTTOM = 60;
const PAD = { l: 52, r: 100, t: PANELS_BOTTOM + Math.ceil(TAB_OUT / Math.SQRT2) + CTL_R + 8, b: 52 };

const OVER = ".lv-ctl, .lv-pop, .lv-over";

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

export function createView(host: HTMLElement, events: ViewEvents) {
  const planLayer = h("div", { class: "lv-plan" });
  const modelLayer = h("div", { class: "lv-model" });
  const marks = s("svg", { class: "lv-marks", "aria-hidden": "true" });
  const hiLayer = s("svg", { class: "lv-marks lv-hi", "aria-hidden": "true" });
  const tab = h("button", { type: "button", class: "lv-ctl" });
  const chip = h("button", { type: "button", class: "lv-ctl", "aria-label": "Explode tiles", title: "Explode tiles" }, icon("explode", 18, 2.2));
  const handle = h("button", { type: "button", class: "lv-ctl gap", "aria-label": "Gap between layers", role: "slider", "aria-valuemin": "0", "aria-valuemax": String(GAP_MAX) }, icon("updown", 16, 2.2));
  const resetBtn = h("button", { type: "button", class: "lv-ctl lv-reset", "aria-label": "Reset view", title: "Reset view" }, icon("reset", 18, 2.2));
  host.classList.add("lv");
  const legendBox = h("div", { class: "lv-legendbox" });
  host.append(planLayer, modelLayer, marks, hiLayer, tab, chip, handle, resetBtn, legendBox);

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
    const W = host.clientWidth;
    const H = host.clientHeight;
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
    planLayer.style.transform = identity ? "" : `matrix(${m.join(",")})`;

    const opacity = state.opacity3d();
    modelLayer.style.opacity = String(opacity);
    preview.set({ frame: { cam, width: W, height: H, offsets: new Map(ex.tiles.map((t) => [t.id, [t.dx, t.dy]])), opacity } });

    const b = ex.bounds;
    const P = (p: Vec3) => project(cam!, p);
    const corner = P([b.x1, b.y1, -gap]);
    const diag = P([b.x1 + 1, b.y1 + 1, -gap]);
    const len = Math.hypot(diag[0] - corner[0], diag[1] - corner[1]) || 1;
    const tabAt = [corner[0] + ((diag[0] - corner[0]) / len) * TAB_OUT, corner[1] + ((diag[1] - corner[1]) / len) * TAB_OUT];
    const placeAt = (el: HTMLElement, x: number, y: number) => (el.style.transform = `translate(${x}px, ${y}px)`);
    placeAt(tab, tabAt[0], tabAt[1]);
    placeAt(chip, tabAt[0] + CHIP_RIGHT, tabAt[1]);
    tab.hidden = false;
    chip.hidden = !multi();
    chip.setAttribute("aria-pressed", String(state.exploded));
    const is3d = state.mode === "3d";
    const tabLabel = is3d ? "Back to plan" : "View in 3D";
    tab.replaceChildren(icon(is3d ? "plan" : "cube", 18, 2.2));
    tab.setAttribute("aria-label", tabLabel);
    tab.title = tabLabel;

    handle.hidden = !is3d;
    const marksOut: SVGElement[] = [];
    if (is3d) {
      const front = P([w / 2, b.y0, -gap]);
      const above = P([w / 2, b.y0, 0]);
      placeAt(handle, front[0], front[1]);
      handle.setAttribute("aria-valuenow", String(gap));
      handle.setAttribute("aria-valuetext", `${gap} mm`);
      marksOut.push(s("line", { x1: above[0], y1: above[1], x2: front[0], y2: front[1], class: "gap-line" }));
      marksOut.push(heightStrip(ex, height));
    }
    marks.replaceChildren(...marksOut);
    marks.style.opacity = String(opacity);
    hiLayer.replaceChildren(...highlightMarks(ex, opacity));

    resetBtn.hidden = zoom === 1;
  }

  function highlightMarks(ex: Exploded, nameOpacity: number): SVGElement[] {
    const z = model!.shape.floor;
    const out: SVGElement[] = [];
    const outline = (r: Rect, cls: string) => {
      for (const p of ex.pieces(r)) {
        const corners: Vec3[] = [
          [p.x + p.dx, p.y + p.dy, z],
          [p.x + p.w + p.dx, p.y + p.dy, z],
          [p.x + p.w + p.dx, p.y + p.d + p.dy, z],
          [p.x + p.dx, p.y + p.d + p.dy, z],
        ];
        out.push(s("polygon", { points: corners.map((c) => project(cam!, c).join(",")).join(" "), class: cls }));
      }
    };
    const { selected, hover } = highlight;
    if (hover && nameOpacity && !(selected && sameRect(hover.rect, selected.rect))) {
      const from = out.length;
      outline(hover.rect, "hi-hover");
      for (const e of out.slice(from)) e.setAttribute("opacity", String(nameOpacity));
    }
    if (selected && nameOpacity) {
      const from = out.length;
      outline(selected.rect, "hi-sel");
      for (const e of out.slice(from)) e.setAttribute("opacity", String(nameOpacity));
      const r = selected.rect;
      const [dx, dy] = ex.offsetAt(r.x + r.w / 2, r.y + r.d / 2);
      const [cx, cy] = project(cam!, [r.x + r.w / 2 + dx, r.y + r.d / 2 + dy, z]);
      const w = selected.name.length * 8 + 14;
      out.push(
        s("g", { class: "hi-name", opacity: nameOpacity }, s("rect", { x: cx - w / 2, y: cy - 11, width: w, height: 22, rx: 6 }), s("text", { x: cx, y: cy }, selected.name)),
      );
    }
    return out;
  }

  function heightStrip(ex: Exploded, height: number): SVGElement {
    const { w } = model!.size;
    const [dx, dy] = ex.offsetAt(w - 1e-3, 1e-3);
    const k = cam!.k;
    const corner = [w + dx, dy];
    const p = (out: number, z: number) => project(cam!, [corner[0] + out / k, corner[1], z]);
    const quad = [p(STRIP_GAP, 0), p(STRIP_GAP, height), p(STRIP_GAP + STRIP_PX, height), p(STRIP_GAP + STRIP_PX, 0)];
    const g = s("g", {});
    g.append(s("polygon", { points: quad.map((q) => q.join(",")).join(" "), class: "strip" }));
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
    g.append(s("text", { class: "strip-t", "text-anchor": "middle", transform: `matrix(${matrix.join(",")})` }, `${mm(height)} mm`));
    return g;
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

  let orbiting: number | null = null;
  let clickable = false;
  host.addEventListener("pointerdown", (e) => {
    clickable = false;
    if (e.button !== 0 || !model) return;
    const target = e.target as Element;
    if (target.closest(OVER)) return;
    if (state.editable() && target.closest(DRAWER_SELECTOR)) return;
    state.orbitStart(e.clientX, e.clientY);
    orbiting = e.pointerId;
    clickable = state.mode === "3d";
  });
  host.addEventListener("pointermove", (e) => {
    if (orbiting !== e.pointerId) return;
    if (!state.orbitMove(e.clientX, e.clientY)) return;
    clickable = false;
    if (!host.hasPointerCapture(e.pointerId)) capture(host, e.pointerId);
    update();
  });
  const endOrbit = (e: PointerEvent) => {
    if (orbiting !== e.pointerId) return;
    orbiting = null;
    state.orbitEnd(performance.now());
    kick();
  };
  host.addEventListener("pointerup", endOrbit);
  host.addEventListener("click", (e) => {
    if (!clickable || !model || !cam) return;
    clickable = false;
    const r = host.getBoundingClientRect();
    const p = unproject(cam, [e.clientX - r.left, e.clientY - r.top], model.shape.floor);
    const at = p && explodedNow().unshift(p[0], p[1]);
    const cell = at && model.cells.find((c) => onFloor(c, at.x, at.y));
    events.pickCell(cell ? cell.id : null);
  });
  host.addEventListener("pointercancel", endOrbit);

  let gapDrag: { y: number; gap0: number } | null = null;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    gapDrag = { y: e.clientY, gap0: state.gap };
    capture(handle, e.pointerId);
  });
  handle.addEventListener("pointermove", (e) => {
    if (!gapDrag || !cam) return;
    const next = gapFromDrag(gapDrag.gap0, e.clientY - gapDrag.y, cam.k, state.pitch);
    if (next !== state.gap) {
      state.gap = next;
      update();
    }
  });
  const endGap = () => (gapDrag = null);
  handle.addEventListener("pointerup", endGap);
  handle.addEventListener("pointercancel", endGap);
  handle.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowUp" || e.key === "ArrowRight" ? GAP_STEP : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -GAP_STEP : 0;
    if (!step) return;
    e.preventDefault();
    state.gap = clampGap(state.gap + step);
    update();
  });

  tab.addEventListener("click", () => {
    state.toggleMode(performance.now());
    kick();
  });
  chip.addEventListener("click", () => {
    state.toggleExplode(performance.now());
    kick();
  });

  let pinch0: number | null = null;
  type Gesture = Event & { scale: number; clientX: number; clientY: number };

  function zoomAbout(next: number, clientX: number, clientY: number) {
    if (!cam || next === zoom) return;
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

  host.addEventListener(
    "wheel",
    (e) => {
      if (!cam || (e.target as Element).closest(".lv-over")) return;
      e.preventDefault();
      if (e.ctrlKey && pinch0 !== null) return;
      zoomAbout(wheelZoom(zoom, e.deltaY, e.ctrlKey), e.clientX, e.clientY);
    },
    { passive: false },
  );
  host.addEventListener("gesturestart", (e) => {
    if (!cam || (e.target as Element).closest(".lv-over")) return;
    e.preventDefault();
    pinch0 = zoom;
  });
  window.addEventListener("gesturechange", (e) => {
    if (pinch0 === null) return;
    e.preventDefault();
    const g = e as Gesture;
    zoomAbout(clampZoom(pinch0 * g.scale), g.clientX, g.clientY);
  });
  window.addEventListener("gestureend", (e) => {
    if (pinch0 === null) return;
    e.preventDefault();
    if (snapZoom(pinch0, zoom) === 1) resetZoom();
    pinch0 = null;
    update();
  });
  function resetZoom() {
    zoom = 1;
    pan = { x: 0, y: 0 };
  }
  resetBtn.addEventListener("click", () => {
    resetZoom();
    update();
  });

  new ResizeObserver(() => update()).observe(host);

  return {
    /** The view's React parts, each portaled into its layer. */
    parts: [
      createPortal(createElement(Preview3D, { store: preview }), modelLayer, "model"),
      createPortal(createElement(ViewLegend, { legend, highlight: highlightKind }), legendBox, "legend"),
    ],
    /** Where the plan is drawn, and what the view tells it. */
    plan: {
      el: planLayer,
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
      marks.replaceChildren();
      hiLayer.replaceChildren();
      tab.hidden = chip.hidden = handle.hidden = resetBtn.hidden = true;
    },
    editable: () => state.editable(),
    resetZoom() {
      resetZoom();
      update();
    },
  };
}

/** The Legend over the view, with the marks the plan shows. */
function ViewLegend({ legend, highlight }: { legend: Store<{ marks: MarkKind[] }>; highlight: (kind: MarkKind | null) => void }) {
  return createElement(Legend, { marks: useStore(legend, (s) => s.marks), highlight });
}
