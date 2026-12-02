// The Editor's one view: the plan (lower layer) and the 3D model (upper
// layer) seen through one orthographic camera. Plan mode edits at Top, and a
// drag on the margin peeks (snapping back on release); 3D mode orbits freely
// and is read-only, with the plan layer `gap` mm below the model. Controls on
// the plan's corner: the Plan/3D tab and the explode chip; in 3D a gap handle
// on its front edge. The wheel zooms about the pointer.
import { EXPLODE_MM, GAP_MAX, GAP_STEP, STRIP_GAP, STRIP_PX, gapFromDrag, labelOpacity, planMatrix, planOrigin, project, viewCentreZ, type Camera, type Vec3 } from "./camera.js";
import { h, icon, s } from "./dom.js";
import { mm } from "./format.js";
import { explodeLayout, type Exploded } from "./pieces.js";
import { DRAWER_SELECTOR, createPlan, type PlanEvents } from "./plan.js";
import { createPreview, type PreviewTile } from "./preview.js";
import { createViewState, type Mode } from "./viewstate.js";
import { wheelZoom } from "./zoom.js";

export interface ViewModel {
  /** The insert, mm. */
  size: { w: number; d: number; h: number };
  tileGap: number;
  tiles: PreviewTile[];
}

/** Room around the drawer at fit, px: strips left and front, tab and explode chip at the back-right. */
const PAD = { l: 52, r: 100, t: 58, b: 52 };
/** The view zooms out at least this much while the tiles are apart (more if they would not fit). */
const EXPLODE_ZOOM_OUT = 0.15;
/** The tab sits this far out from the plan's back-right corner, px (diagonally, outward in the plan's plane). */
const TAB_OUT = 37;
/** The explode chip sits this far right of the tab, px. */
const CHIP_RIGHT = 40;

const footprints = (m: ViewModel) => m.tiles.map((t) => ({ id: t.id, ...t.footprint }));

export function createView(host: HTMLElement, events: PlanEvents, opts: { onMode(mode: Mode): void }) {
  const planLayer = h("div", { class: "lv-plan" });
  const modelLayer = h("div", { class: "lv-model" });
  const marks = s("svg", { class: "lv-marks", "aria-hidden": "true" });
  const tab = h("button", { type: "button", class: "lv-ctl" });
  const chip = h("button", { type: "button", class: "lv-ctl", "aria-label": "Explode tiles", title: "Explode tiles" }, icon("explode", 18, 2.2));
  const handle = h("button", { type: "button", class: "lv-ctl gap", "aria-label": "Gap between layers", role: "slider", "aria-valuemin": "0", "aria-valuemax": String(GAP_MAX) }, icon("updown", 16, 2.2));
  const resetBtn = h("button", { type: "button", class: "ib sm lv-reset", "aria-label": "Reset view", title: "Reset view" }, icon("reset", 14));
  host.classList.add("lv");
  host.append(planLayer, modelLayer, marks, tab, chip, handle, resetBtn);

  const plan = createPlan(planLayer, events);
  const preview = createPreview(modelLayer);
  const state = createViewState();

  let model: ViewModel | null = null;
  let zoom = 1;
  let pan = { x: 0, y: 0 };
  let exploded: { dist: number; layout: Exploded } | null = null;
  let mode: Mode = state.mode;
  let cam: Camera | null = null;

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

  /** Lay out both layers and the controls for the current state. */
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

    // Plan layer: drawn flat in plan px, then laid on z = −gap.
    const { ox, oy } = planOrigin(cam);
    plan.setFrame({ width: W, height: H, k, ox, oy, exploded: ex, editable: nowEditable, labelOpacity: labelOpacity(state.pitch) });
    const m = planMatrix(cam, -gap);
    const identity = Math.abs(m[0] - 1) + Math.abs(m[1]) + Math.abs(m[2]) + Math.abs(m[3] - 1) + Math.abs(m[4]) + Math.abs(m[5]) < 1e-6;
    planLayer.style.transform = identity ? "" : `matrix(${m.join(",")})`;

    // 3D layer: fades in with tilt.
    const opacity = state.modelOpacity();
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
    const at = (el: HTMLElement, x: number, y: number) => (el.style.transform = `translate(${x}px, ${y}px)`);
    at(tab, tabAt[0], tabAt[1]);
    at(chip, tabAt[0] + CHIP_RIGHT, tabAt[1]);
    tab.hidden = false;
    chip.hidden = !multi();
    chip.setAttribute("aria-pressed", String(state.exploded));
    const is3d = state.mode === "3d";
    tab.replaceChildren(icon(is3d ? "plan" : "cube", 18, 2.2));
    tab.setAttribute("aria-label", is3d ? "Back to plan" : "View in 3D");
    tab.title = is3d ? "Back to plan" : "View in 3D";

    // 3D only: the gap handle on the front-edge midpoint, a dashed line up to the model, and the height strip.
    handle.hidden = !is3d;
    const marksOut: SVGElement[] = [];
    if (is3d) {
      const front = P([w / 2, b.y0, -gap]);
      const above = P([w / 2, b.y0, 0]);
      at(handle, front[0], front[1]);
      handle.setAttribute("aria-valuenow", String(gap));
      handle.setAttribute("aria-valuetext", `${gap} mm`);
      marksOut.push(s("line", { x1: above[0], y1: above[1], x2: front[0], y2: front[1], class: "gap-line" }));
      marksOut.push(heightStrip(ex, height));
    }
    marks.replaceChildren(...marksOut);
    marks.style.opacity = String(opacity);

    resetBtn.hidden = zoom === 1;
    if (state.mode !== mode) {
      mode = state.mode;
      opts.onMode(mode);
    }
  }

  /** "<H> mm" strip standing beside the model's front-right corner, in the plane of the right side. */
  function heightStrip(ex: Exploded, height: number): SVGElement {
    const { w } = model!.size;
    const [dx, dy] = ex.offsetAt(w - 1e-3, 1e-3);
    const k = cam!.k;
    const X0 = [w + dx, dy];
    const p = (out: number, z: number) => project(cam!, [X0[0] + out / k, X0[1], z]);
    const quad = [p(STRIP_GAP, 0), p(STRIP_GAP, height), p(STRIP_GAP + STRIP_PX, height), p(STRIP_GAP + STRIP_PX, 0)];
    const g = s("g", {});
    g.append(s("polygon", { points: quad.map((q) => q.join(",")).join(" "), class: "strip" }));
    // Text lies in the strip: reading along Z, never upside down.
    const o = p(STRIP_GAP + STRIP_PX / 2, height / 2);
    const along = (a: Vec3) => {
      const q = project(cam!, [X0[0] + a[0], X0[1] + a[1], height / 2 + a[2]]);
      const c = project(cam!, [X0[0], X0[1], height / 2]);
      return [(q[0] - c[0]) / k, (q[1] - c[1]) / k];
    };
    let u = along([0, 0, 1]);
    let v = along([1, 0, 0]);
    if (u[0] * v[1] - u[1] * v[0] < 0) v = [-v[0], -v[1]];
    if (u[0] < -1e-3 || (Math.abs(u[0]) <= 1e-3 && u[1] > 0)) {
      u = [-u[0], -u[1]];
      v = [-v[0], -v[1]];
    }
    g.append(s("text", { class: "strip-t", "text-anchor": "middle", transform: `matrix(${[u[0], u[1], v[0], v[1], o[0], o[1]].join(",")})` }, `${mm(height)} mm`));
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
  host.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !model) return;
    const target = e.target as Element;
    if (target.closest(".lv-ctl, .lv-reset")) return;
    if (state.editable() && target.closest(DRAWER_SELECTOR)) return;
    state.orbitStart(e.clientX, e.clientY);
    orbiting = e.pointerId;
  });
  host.addEventListener("pointermove", (e) => {
    if (orbiting !== e.pointerId) return;
    if (!state.orbitMove(e.clientX, e.clientY)) return;
    if (!host.hasPointerCapture(e.pointerId)) {
      try {
        // Captured, the click that ends the drag lands on the view, not on the plan.
        host.setPointerCapture(e.pointerId);
      } catch {
        // synthetic pointers can't be captured
      }
    }
    update();
  });
  const endOrbit = (e: PointerEvent) => {
    if (orbiting !== e.pointerId) return;
    orbiting = null;
    state.orbitEnd(performance.now());
    kick();
  };
  host.addEventListener("pointerup", endOrbit);
  host.addEventListener("pointercancel", endOrbit);

  let gapDrag: { y: number; gap0: number } | null = null;
  handle.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    gapDrag = { y: e.clientY, gap0: state.gap };
    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // synthetic pointers can't be captured
    }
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
    state.gap = Math.min(GAP_MAX, Math.max(0, state.gap + step));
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

  host.addEventListener(
    "wheel",
    (e) => {
      if (!cam) return;
      e.preventDefault();
      const next = wheelZoom(zoom, e.deltaY);
      if (next === zoom) return;
      // About the pointer: what is under it stays under it.
      const r = host.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      const f = next / zoom;
      pan = { x: px - (px - cam.screen[0]) * f - (cam.screen[0] - pan.x), y: py - (py - cam.screen[1]) * f - (cam.screen[1] - pan.y) };
      zoom = next;
      // Close enough to fit: back to it exactly (the reset button goes).
      if (Math.abs(zoom - 1) < 0.04) resetZoom();
      update();
    },
    { passive: false },
  );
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
    /** Show a generated design in both layers. */
    setModel(next: ViewModel) {
      model = next;
      exploded = null;
      preview.update({ tiles: next.tiles, labels: true });
      update();
    },
    /** Nothing to show (a design that doesn't generate). */
    clearModel() {
      model = null;
      cam = null;
      exploded = null;
      preview.update({ tiles: [] });
      plan.clear();
      marks.replaceChildren();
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
