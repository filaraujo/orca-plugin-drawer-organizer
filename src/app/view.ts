// The Editor's one view: the plan (lower layer) and the 3D model (upper
// layer) seen through one orthographic camera. Plan mode edits at Top, and a
// drag on the margin peeks (snapping back on release); 3D mode orbits freely
// and is read-only, with the plan layer `gap` mm below the model. Controls on
// the plan's corner: the Plan/3D tab and the explode chip; in 3D a gap handle
// on its front edge. Bottom-right: reset (when zoomed) and the legend. The
// wheel and a trackpad pinch zoom about the pointer.
import { GAP_MAX, GAP_STEP, clampGap, gapFromDrag, labelOpacity, planMatrix, planOrigin, project, unproject, viewCentreZ, type Camera, type Vec3 } from "./camera.js";
import { capture, h, icon, s } from "./dom.js";
import { mm } from "./format.js";
import { createLegend } from "./legend.js";
import { EXPLODE_MM, explodeLayout, type Exploded } from "./pieces.js";
import { DRAWER_SELECTOR, STRIP_GAP, STRIP_PX, createPlan, type PlanEvents } from "./plan.js";
import { NO_SHAPE, createPreview, type PreviewSelection, type PreviewShape, type PreviewTile } from "./preview.js";
import { createViewState } from "./viewstate.js";
import type { Rect } from "../core/index.js";
import type { ColoredCell } from "./cellcolors.js";
import { mainPart, onFloor, outlineEdges, type Floor } from "./floorshape.js";
import { clampZoom, snapZoom, wheelZoom } from "./zoom.js";

export interface ViewModel {
  /** The insert, mm. */
  size: { w: number; d: number; h: number };
  tileGap: number;
  /** Floor and scoop, as the tiles were built. */
  shape: PreviewShape;
  tiles: PreviewTile[];
  /** The compartments as laid out, with their colours: each floor takes its compartment's. */
  cells: ColoredCell[];
}

/** Compartments marked on the model's floors (#117): the selected one (with its name) and the one hovered in the strip. */
export interface CellHighlight {
  /** A notched compartment (#152) with its floor's parts: outlined step by step. */
  selected: { rect: Floor; name: string } | null;
  /** `rect` on the floors; `raw` (its compartments' faces on the dividers) on the plan's walls. */
  hover: { rect: Floor; raw: Rect & { region?: readonly Rect[] } } | null;
}

/** The view zooms out at least this much while the tiles are apart (more if they would not fit). */
const EXPLODE_ZOOM_OUT = 0.15;
/** The tab sits this far out from the plan's back-right corner, px (diagonally, outward in the plan's plane). */
const TAB_OUT = 37;
/** The explode chip sits this far right of the tab, px. */
const CHIP_RIGHT = 40;
/** The corner controls' radius, px (`.lv-ctl`: 32 px circles). */
const CTL_R = 16;
/** The editor's floating panels end this far down the view, px (12 + 48). */
const PANELS_BOTTOM = 60;
/**
 * Room around the drawer at fit, px: strips left and front, tab and explode
 * chip at the back-right. At Top the tab's top is TAB_OUT/√2 + CTL_R above
 * the back edge; it clears the panels by 8 px.
 */
const PAD = { l: 52, r: 100, t: PANELS_BOTTOM + Math.ceil(TAB_OUT / Math.SQRT2) + CTL_R + 8, b: 52 };

/** Controls and overlays (the editor's panels are `lv-over`): a press on one never orbits, peeks or edits. */
const OVER = ".lv-ctl, .lv-pop, .lv-over";

const sameRect = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.d === b.d;

const footprints = (m: ViewModel) => m.tiles.map((t) => ({ id: t.id, ...t.footprint }));

export interface ViewEvents extends PlanEvents {
  /** A click on a compartment's floor in 3D (null: on none). */
  pickCell(id: string | null): void;
}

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
  host.append(planLayer, modelLayer, marks, hiLayer, tab, chip, handle, resetBtn);

  const legend = createLegend(host, (kind) => plan.setHighlight(kind));
  const plan = createPlan(planLayer, events, (kinds) => legend.setMarks(kinds));
  const preview = createPreview(modelLayer);
  const state = createViewState();

  let model: ViewModel | null = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let exploded: { dist: number; layout: Exploded } | null = null;
  let cam: Camera | null = null;
  let highlight: CellHighlight = { selected: null, hover: null };

  const multi = () => !!model && model.tiles.length > 1;

  /** The tiles apart by the current animation step; one object per step (the plan redraws on a new one). */
  function explodedNow(): Exploded {
    const m = model!;
    const dist = multi() ? EXPLODE_MM * state.explodeT : 0;
    if (!exploded || exploded.dist !== dist) {
      exploded = { dist, layout: explodeLayout(footprints(m), m.size, m.tileGap, dist) };
    }
    return exploded.layout;
  }

  /** The outer edges with the tiles fully apart. */
  let apartCache: { model: ViewModel; bounds: Exploded["bounds"] } | null = null;
  function apartBounds() {
    const m = model!;
    if (apartCache?.model !== m) {
      apartCache = { model: m, bounds: explodeLayout(footprints(m), m.size, m.tileGap, EXPLODE_MM).bounds };
    }
    return apartCache.bounds;
  }

  /** Lay out both layers and the controls for the current state. `redraw` false: the plan is rendered next (setModel). */
  function update(redraw = true) {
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

    // Plan layer: drawn flat in plan px, then laid on z = −gap.
    const { ox, oy } = planOrigin(cam);
    plan.setFrame({ width: W, height: H, k, ox, oy, exploded: ex, editable: nowEditable, labelOpacity: labelOpacity(state.pitch) }, redraw);
    const m = planMatrix(cam, -gap);
    const identity = Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) + Math.abs(m[4]) + Math.abs(m[5]) < 1e-6;
    planLayer.style.transform = identity ? "" : `matrix(${m.join(",")})`;

    // 3D layer: fades in with tilt.
    const opacity = state.opacity3d();
    modelLayer.style.opacity = String(opacity);
    preview.setOffsets(new Map(ex.tiles.map((t) => [t.id, [t.dx, t.dy]])));
    preview.setCamera(cam, W, H);
    if (opacity > 0) preview.render();

    // Controls follow the outer tiles: tab and chip at the back-right corner of the plan layer.
    const b = ex.bounds;
    const P = (p: Vec3) => project(cam!, p);
    // Outward along the plan's own diagonal, so it stays outside the corner at every angle.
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

    // 3D only: the gap handle on the front-edge midpoint, a dashed line up to the model, and the height strip.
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

  /** The highlighted compartments, outlined on their floors (on every tile they span) in 3D only, the selected one's name over it. */
  function highlightMarks(ex: Exploded, nameOpacity: number): SVGElement[] {
    const z = model!.shape.floor;
    const out: SVGElement[] = [];
    const outline = (r: Floor, cls: string) => {
      if (r.parts) {
        // Notched (#152): its floor's outline, edge by edge, on every tile it crosses.
        for (const e of outlineEdges(r.parts, 0)) {
          const line: Rect = e.vertical ? { x: e.at - 0.005, y: e.a, w: 0.01, d: e.b - e.a } : { x: e.a, y: e.at - 0.005, w: e.b - e.a, d: 0.01 };
          for (const p of ex.pieces(line)) {
            const ends: Vec3[] = e.vertical
              ? [[e.at + p.dx, p.y + p.dy, z], [e.at + p.dx, p.y + p.d + p.dy, z]]
              : [[p.x + p.dx, e.at + p.dy, z], [p.x + p.w + p.dx, e.at + p.dy, z]];
            const [a, b] = ends.map((c) => project(cam!, c));
            out.push(s("line", { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: cls, "stroke-linecap": "square" }));
          }
        }
        return;
      }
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
    // Both fade in with the model, the selected one's name too: the plan outlines them on their walls
    // and labels its compartments itself (#139).
    if (hover && nameOpacity && !(selected && sameRect(hover.rect, selected.rect))) {
      const from = out.length;
      outline(hover.rect, "hi-hover");
      for (const e of out.slice(from)) e.setAttribute("opacity", String(nameOpacity));
    }
    if (selected && nameOpacity) {
      const from = out.length;
      outline(selected.rect, "hi-sel");
      for (const e of out.slice(from)) e.setAttribute("opacity", String(nameOpacity));
      const r = mainPart(selected.rect);
      const [dx, dy] = ex.offsetAt(r.x + r.w / 2, r.y + r.d / 2);
      const [cx, cy] = project(cam!, [r.x + r.w / 2 + dx, r.y + r.d / 2 + dy, z]);
      const w = selected.name.length * 8 + 14;
      out.push(
        s("g", { class: "hi-name", opacity: nameOpacity }, s("rect", { x: cx - w / 2, y: cy - 11, width: w, height: 22, rx: 6 }), s("text", { x: cx, y: cy }, selected.name)),
      );
    }
    return out;
  }

  /** "<H> mm" strip standing beside the model's front-right corner (following its tile), in the front plane, out to the right. */
  function heightStrip(ex: Exploded, height: number): SVGElement {
    const { w } = model!.size;
    const [dx, dy] = ex.offsetAt(w - 1e-3, 1e-3);
    const k = cam!.k;
    const corner = [w + dx, dy];
    /** Screen point `out` px right of the corner, at height z. */
    const p = (out: number, z: number) => project(cam!, [corner[0] + out / k, corner[1], z]);
    const quad = [p(STRIP_GAP, 0), p(STRIP_GAP, height), p(STRIP_GAP + STRIP_PX, height), p(STRIP_GAP + STRIP_PX, 0)];
    const g = s("g", {});
    g.append(s("polygon", { points: quad.map((q) => q.join(",")).join(" "), class: "strip" }));
    // Text lies in the strip: reading along Z, never upside down.
    const o = p(STRIP_GAP + STRIP_PX / 2, height / 2);
    /** Screen px per px of a world direction from the strip's middle (foreshortening). */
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

  // ---- animation ------------------------------------------------------------ //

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

  // ---- pointer: orbit on the margin (anywhere in 3D), gap handle ---------- //

  let orbiting: number | null = null;
  /** The press that may end in a click on a floor in 3D: false once it orbits. */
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
    // Captured, the click that ends the drag lands on the view, not on the plan.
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
  // In 3D a click (no orbit) on a floor picks its compartment.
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
    // A slider: up and right widen the gap.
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

  // ---- zoom ------------------------------------------------------------------ //

  // A trackpad pinch as WebKit sends it (Orca's macOS view): gesture events, `scale` relative to the pinch's start.
  /** The zoom when the pinch began; null: no pinch. */
  let pinch0: number | null = null;
  type Gesture = Event & { scale: number; clientX: number; clientY: number };

  /** Zoom to `next` about a client point: what is under it stays under it. */
  function zoomAbout(next: number, clientX: number, clientY: number) {
    if (!cam || next === zoom) return;
    const r = host.getBoundingClientRect();
    const px = clientX - r.left;
    const py = clientY - r.top;
    const f = next / zoom;
    pan = { x: px - (px - cam.screen[0]) * f - (cam.screen[0] - pan.x), y: py - (py - cam.screen[1]) * f - (cam.screen[1] - pan.y) };
    const prev = zoom;
    zoom = next;
    // Close enough to fit: back to it exactly (the reset button goes); a WebKit pinch when it ends.
    if (pinch0 === null && snapZoom(prev, zoom) === 1) resetZoom();
    update();
  }

  // The wheel, and a trackpad pinch as Chromium sends it (`ctrlKey`, which also stops the page zooming).
  host.addEventListener(
    "wheel",
    (e) => {
      if (!cam || (e.target as Element).closest(".lv-over")) return;
      e.preventDefault();
      if (e.ctrlKey && pinch0 !== null) return; // the gesture events have it
      zoomAbout(wheelZoom(zoom, e.deltaY, e.ctrlKey), e.clientX, e.clientY);
    },
    { passive: false },
  );
  host.addEventListener("gesturestart", (e) => {
    if (!cam || (e.target as Element).closest(".lv-over")) return;
    e.preventDefault();
    pinch0 = zoom;
  });
  // On the window: a redraw replaces the element the pinch began on, and its events no longer reach the host.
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
    plan,
    /**
     * Show a generated design in both layers; the caller renders the plan next (its new frame isn't
     * drawn with the old input). `meshes` false: its tiles come without meshes (a plan-only frame
     * mid-drag, #271), so the hidden 3D layer keeps its last ones until the next.
     */
    setModel(next: ViewModel, meshes = true) {
      model = next;
      exploded = null;
      if (meshes) preview.update(next.tiles, next.shape, next.cells);
      update(false);
    },
    /** The plan's selection, shown on the model too. */
    setSelection(next: PreviewSelection) {
      if (preview.setSelection(next)) update();
    },
    /** Mark compartments on the floors and the plan: the selected one, the one hovered in the strip. */
    setHighlight(next: CellHighlight) {
      highlight = next;
      const { selected, hover } = next;
      plan.setHover(hover && !(selected && sameRect(hover.rect, selected.rect)) ? hover.raw : null);
      update();
    },
    /** Nothing to show (a design that doesn't generate). */
    clearModel() {
      model = null;
      cam = null;
      exploded = null;
      preview.update([], NO_SHAPE);
      plan.clear();
      marks.replaceChildren();
      hiLayer.replaceChildren();
      tab.hidden = chip.hidden = handle.hidden = resetBtn.hidden = true;
      preview.render();
    },
    /** Edits are allowed: Plan mode, at rest at Top. */
    editable: () => state.editable(),
    /** Back to fit. */
    resetZoom() {
      resetZoom();
      update();
    },
  };
}
