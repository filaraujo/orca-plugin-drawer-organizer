// 2D top view of the tray, drawn in screen px (front at the bottom):
// - click a compartment to select it; two icons under its size arm placement
//   of a new divider: a ghost follows the mouse (snaps to the centre and to
//   dividers within 4 mm, Shift flips it, orange when a part would be under
//   5 mm); a click places it
// - drag a divider to move it; click one to select it
// - tile tints and ids, double orange tile seams, dashed forced floor seams,
//   hollow finger notches, "H40" custom heights, mm scales with a shared 0
// - the wheel zooms about the pointer
// - as an inset (3D is the main view) it is small, fitted and read-only; its zoom and scroll come back with it
import type { Axis, Compartment, GeneratedDivider, Rect } from "../core/index.js";
import { h, icon, s } from "./dom.js";
import { mm } from "./format.js";
import { placeGhost, type Ghost } from "./placement.js";
import type { TileColor } from "./tiles.js";
import { wheelZoom } from "./zoom.js";

export type Selection = { kind: "cell" | "divider"; id: string } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  wall: number;
  /** Inner sizes after seams (labels). */
  compartments: Compartment[];
  /** Compartments as laid out, before seams shrink them (hit areas, placement). */
  raw: Map<string, Rect>;
  dividers: GeneratedDivider[];
  forcedSeams: { axis: Axis; position: number; span: [number, number] }[];
  /** Tiles to tint; empty for a single tile that fits. */
  tiles: { id: string; x: number; y: number; w: number; d: number; color: TileColor; fits: boolean }[];
  selection: Selection;
  hiTile: string | null;
  armed: { cellId: string; axis: Axis } | null;
  /** Dashed split preview: divider centrelines across a compartment. */
  preview: { cell: Rect; axis: Axis; centres: number[] } | null;
}

export interface PlanEvents {
  select(sel: Selection): void;
  /** A divider drag begins; `drag` calls follow until `done`. */
  dragStart(divider: GeneratedDivider): void;
  /** Divider moved `deltaMm` along its axis since the drag started. */
  drag(deltaMm: number, done: boolean): void;
  /** Arm (or with null, disarm) placing a divider in a compartment. */
  arm(cellId: string, axis: Axis | null): void;
  /** Place a divider: `u` is the first part's inner length (mm). */
  place(cellId: string, axis: Axis, u: number): void;
}

const PAD = { l: 58, r: 30, t: 34, b: 62 };
/** Margins of the small inset plan: no scales or side labels; room on the right for the swap button. */
const INSET_PAD = { l: 10, r: 36, t: 10, b: 10 };
const INK = "#2A3038";
const TEAL = "#0B7A70";
const ORANGE = "#C2410C";
const DIV_PX = 6;
/** Room kept on the right for the pinned 3D preview, px. */
const PREVIEW_W = 280;
/** A divider drag starts once the pointer has moved this far, px. */
const DRAG_PX = 3;

export function createPlan(host: HTMLElement, events: PlanEvents) {
  const svg = s("svg", { class: "plan" });
  const overlay = h("div", { class: "plan-overlay" });
  const stage = h("div", { class: "plan-stage" }, svg, overlay);
  const scroller = h("div", { class: "plan-scroll" }, stage);
  host.append(scroller);

  let input: PlanInput | undefined;
  let zoom = 1;
  /** Shown small in a corner, read-only, fitted. */
  let inset = false;
  let pad = PAD;
  /** Scroll of the zoomed main view while it is the inset. */
  let scrollKept = { left: 0, top: 0 };
  let k = 1; // px per mm
  let drag: { start: number; axis: Axis; moved: boolean } | null = null;
  let justDragged = false;
  let ghost: { cellId: string; axis: Axis; g: Ghost } | null = null;
  let lastPointer: { x: number; y: number } | null = null;
  let shift = false;
  const ghostLayer = s("g", { class: "ghost" });

  const X = (x: number) => pad.l + x * k;
  const Y = (y: number) => pad.t + ((input?.size.d ?? 0) - y) * k;
  /** Pointer → insert mm. */
  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = svg.getBoundingClientRect();
    return { x: (e.clientX - r.left - pad.l) / k, y: (input?.size.d ?? 0) - (e.clientY - r.top - pad.t) / k };
  };

  /** px per mm that fits the pane; keeps clear of the pinned 3D preview when that costs little. */
  function fitScale() {
    if (!input) return 1;
    const d = Math.max(scroller.clientHeight - pad.t - pad.b, 50) / input.size.d;
    const scale = (right: number) => Math.min(Math.max(scroller.clientWidth - pad.l - right, 50) / input!.size.w, d);
    const full = scale(pad.r);
    const clear = scale(PREVIEW_W);
    const reserve = !inset && clear >= 0.85 * full;
    // The plan centres in what is left beside the preview.
    scroller.style.paddingRight = reserve ? `${PREVIEW_W - pad.r}px` : "0";
    return Math.max(reserve ? clear : full, 0.05);
  }

  function niceStep() {
    const target = 70 / k; // a label every ~70 px
    return [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((v) => v >= target) ?? 1000;
  }

  function draw() {
    if (!input) return;
    const { w, d } = input.size;
    pad = inset ? INSET_PAD : PAD;
    // The inset is always fitted; the main view's zoom is kept for when it comes back.
    k = fitScale() * (inset ? 1 : zoom);
    const W = w * k + pad.l + pad.r;
    const H = d * k + pad.t + pad.b;
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    stage.style.width = `${W}px`;
    stage.style.height = `${H}px`;
    const out: SVGElement[] = [];
    const r = Math.min(input.cornerRadius * k, 10);

    // Ground
    out.push(s("rect", { x: X(0), y: Y(d), width: w * k, height: d * k, rx: r, fill: "#fff" }));

    // Tile tints; outlines (hovered, too large) go on top of the walls later.
    const outlines: SVGElement[] = [];
    for (const t of input.tiles) {
      const rect = { x: X(t.x), y: Y(t.y + t.d), width: t.w * k, height: t.d * k };
      out.push(s("rect", { ...rect, fill: t.color.tint, class: "tint" }));
      out.push(s("text", { x: X(t.x + t.w) - 8, y: Y(t.y) - 8, "text-anchor": "end", class: "tile-id", fill: t.color.ink }, t.id));
      const edge = !t.fits ? ORANGE : input.hiTile === t.id ? t.color.dot : null;
      if (edge) {
        outlines.push(
          s("rect", { x: rect.x + 1.5, y: rect.y + 1.5, width: Math.max(rect.width - 3, 0), height: Math.max(rect.height - 3, 0), fill: "none", stroke: edge, "stroke-width": 3, class: "nohit" }),
        );
      }
    }

    // Compartments: hit areas
    for (const [id, c] of input.raw) {
      const sel = input.selection?.kind === "cell" && input.selection.id === id;
      const armed = input.armed?.cellId === id;
      out.push(
        s("rect", {
          class: `cmp${sel ? " selected" : ""}${armed ? " armed" : ""}`,
          x: X(c.x),
          y: Y(c.y + c.d),
          width: c.w * k,
          height: c.d * k,
          "data-cell": id,
        }),
      );
    }

    // Split preview
    if (input.preview) {
      const { cell: c, axis, centres } = input.preview;
      for (const p of centres) {
        const at = axis === "x" ? { x1: X(p), x2: X(p), y1: Y(c.y), y2: Y(c.y + c.d) } : { x1: X(c.x), x2: X(c.x + c.w), y1: Y(p), y2: Y(p) };
        out.push(s("line", { ...at, stroke: TEAL, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" }));
      }
    }

    // Forced floor seams
    for (const f of input.forcedSeams) {
      const [a, b] = f.span;
      const at = f.axis === "x" ? { x1: X(f.position), x2: X(f.position), y1: Y(a), y2: Y(b) } : { x1: X(a), x2: X(b), y1: Y(f.position), y2: Y(f.position) };
      out.push(s("line", { ...at, stroke: ORANGE, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" }));
    }

    // Dividers
    const tags: SVGElement[] = [];
    for (const v of input.dividers) {
      const sel = input.selection?.kind === "divider" && input.selection.id === v.id;
      const vertical = v.axis === "x";
      const c = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      const [a, b] = vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      const seg = (off: number) =>
        vertical ? { x1: X(c) + off, x2: X(c) + off, y1: Y(a), y2: Y(b) } : { x1: X(a), x2: X(b), y1: Y(c) + off, y2: Y(c) + off };
      if (v.seam && !sel) {
        out.push(s("rect", vertical ? { x: X(c) - 3.5, y: Y(b), width: 7, height: (b - a) * k, fill: "#fff" } : { x: X(a), y: Y(c) - 3.5, width: (b - a) * k, height: 7, fill: "#fff" }));
        out.push(s("line", { ...seg(-2.5), stroke: ORANGE, "stroke-width": 2 }));
        out.push(s("line", { ...seg(2.5), stroke: ORANGE, "stroke-width": 2 }));
      } else {
        out.push(s("line", { ...seg(0), stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
      }
      const mid = (a + b) / 2;
      if (v.effectiveNotch) {
        const n = v.effectiveNotch.width * k;
        tags.push(
          s(
            "rect",
            vertical
              ? { x: X(c) - DIV_PX / 2, y: Y(mid) - n / 2, width: DIV_PX, height: n }
              : { x: X(mid) - n / 2, y: Y(c) - DIV_PX / 2, width: n, height: DIV_PX },
            ),
        );
        tags[tags.length - 1].setAttribute("class", "notch");
        if (sel) tags[tags.length - 1].setAttribute("stroke", TEAL);
      }
      if (v.height !== undefined) {
        const text = `H${mm(v.effectiveHeight)}`;
        const tw = text.length * 6.4 + 8;
        const shift = v.effectiveNotch ? (v.effectiveNotch.width * k) / 2 + 14 : 0;
        const [tx, ty] = vertical ? [X(c), Y(mid) - shift] : [X(mid) + shift, Y(c)];
        tags.push(s("rect", { x: tx - tw / 2, y: ty - 8, width: tw, height: 16, rx: 4, class: "htag" }));
        tags.push(s("text", { x: tx, y: ty + 0.5, class: "htag-t" }, text));
      }
      const grab = vertical ? { x1: X(c), x2: X(c), y1: Y(a), y2: Y(b) } : { x1: X(a), x2: X(b), y1: Y(c), y2: Y(c) };
      const hit = s("line", { ...grab, class: `dv-hit ${v.axis}`, "data-div": v.id });
      hit.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || inset) return;
        e.stopPropagation();
        try {
          svg.setPointerCapture(e.pointerId);
        } catch {
          // synthetic pointers can't be captured; moves still reach the svg
        }
        drag = { start: vertical ? e.clientX : e.clientY, axis: v.axis, moved: false };
        events.select({ kind: "divider", id: v.id });
        events.dragStart(v);
      });
      tags.push(hit);
    }

    // Outer wall, same weight as the dividers
    out.push(
      s("rect", {
        x: X(0) + DIV_PX / 2,
        y: Y(d) + DIV_PX / 2,
        width: Math.max(w * k - DIV_PX, 0),
        height: Math.max(d * k - DIV_PX, 0),
        rx: Math.max(r - DIV_PX / 2, 0),
        fill: "none",
        stroke: INK,
        "stroke-width": DIV_PX,
        class: "nohit",
      }),
    );
    out.push(...outlines, ...tags);

    // Compartment sizes
    const labels: { id: string; x: number; y: number }[] = [];
    for (const c of inset ? [] : input.compartments) {
      const raw = input.raw.get(c.id);
      const sel = input.selection?.kind === "cell" && input.selection.id === c.id;
      const text = `${mm(c.w)} × ${mm(c.d)}`;
      const cx = X(c.x + c.w / 2);
      const cy = Y(c.y + c.d / 2) + (sel ? -11 : 0);
      const fits = c.w * k > text.length * 6.6 + 8 && c.d * k > 18;
      const shrunk = !!raw && (Math.abs(raw.w - c.w) > 1e-6 || Math.abs(raw.d - c.d) > 1e-6);
      const g = s("g", { class: `lbl${fits || sel ? "" : " small"}`, "data-cell": c.id });
      g.append(s("text", { x: cx, y: cy }, text));
      if (shrunk) {
        const tw = text.length * 6.1;
        g.append(s("line", { x1: cx - tw / 2, x2: cx + tw / 2, y1: cy + 8, y2: cy + 8, class: "dotted" }));
        g.append(s("title", {}, `${mm(raw!.w)} × ${mm(raw!.d)} before the seam wall`));
        g.classList.add("shrunk");
      }
      out.push(g);
      labels.push({ id: c.id, x: cx, y: cy });
    }

    if (!inset) out.push(...scales(w, d));
    out.push(ghostLayer);
    svg.replaceChildren(...out);
    drawGhost();
    drawOverlay(labels);
  }

  function scales(w: number, d: number): SVGElement[] {
    const out: SVGElement[] = [];
    const step = niceStep();
    const tick = (x1: number, y1: number, x2: number, y2: number) => s("line", { x1, y1, x2, y2, class: "tick-m" });
    const xs: number[] = [];
    for (let v = step; (w - v) * k > 56; v += step) xs.push(v);
    for (const v of [...xs, w]) {
      out.push(tick(X(v), Y(0) + 2, X(v), Y(0) + 7));
      out.push(s("text", { x: X(v), y: Y(0) + 20, class: "tick", "text-anchor": v === w ? "end" : "middle" }, v === w ? `${mm(w)} mm` : String(v)));
    }
    const ys: number[] = [];
    for (let v = step; (d - v) * k > 20; v += step) ys.push(v);
    for (const v of [...ys, d]) {
      out.push(tick(X(0) - 7, Y(v), X(0) - 2, Y(v)));
      out.push(s("text", { x: X(0) - 10, y: Y(v) + (v === d ? 8 : 3.5), class: "tick", "text-anchor": "end" }, v === d ? `${mm(d)} mm` : String(v)));
    }
    out.push(tick(X(0), Y(0) + 2, X(0), Y(0) + 7), tick(X(0) - 7, Y(0), X(0) - 2, Y(0)));
    out.push(s("text", { x: X(0) - 10, y: Y(0) + 20, class: "tick", "text-anchor": "end" }, "0"));
    out.push(s("text", { x: X(w / 2), y: Y(d) - 12, class: "side" }, "BACK"));
    const front = s("g", { class: "side" });
    front.append(
      s("path", { d: `M${X(w / 2) - 30} ${Y(0) + 36}v10m-4 -4l4 4l4 -4`, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      s("text", { x: X(w / 2) + 6, y: Y(0) + 46 }, "FRONT"),
    );
    out.push(front);
    return out;
  }

  function drawGhost() {
    ghostLayer.replaceChildren();
    if (!input || !ghost) return;
    const c = input.raw.get(ghost.cellId);
    if (!c) return;
    const { g, axis } = ghost;
    const col = g.ok ? TEAL : ORANGE;
    const at = axis === "x" ? { x1: X(g.centre), x2: X(g.centre), y1: Y(c.y), y2: Y(c.y + c.d) } : { x1: X(c.x), x2: X(c.x + c.w), y1: Y(g.centre), y2: Y(g.centre) };
    ghostLayer.append(s("line", { ...at, stroke: col, "stroke-width": DIV_PX, opacity: 0.7 }));
    const text = axis === "x" ? `${mm(g.parts[0])} | ${mm(g.parts[1])} mm` : `${mm(g.parts[1])} / ${mm(g.parts[0])} mm`;
    const tw = text.length * 6.4 + 12;
    const [lx, ly] = axis === "x" ? [X(g.centre) - tw / 2, Y(c.y + c.d) + 10] : [X(c.x) + 10, Y(g.centre) - 10];
    ghostLayer.append(
      s("rect", { x: lx, y: ly, width: tw, height: 20, rx: 5, fill: col }),
      s("text", { x: lx + tw / 2, y: ly + 14, class: "ghost-t" }, text),
    );
  }

  function updateGhost() {
    const was = ghost;
    ghost = null;
    if (input?.armed && lastPointer) {
      const c = input.raw.get(input.armed.cellId);
      const p = lastPointer;
      if (c && p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.d) {
        const axis: Axis = shift ? (input.armed.axis === "x" ? "y" : "x") : input.armed.axis;
        const snaps = input.dividers.filter((v) => v.axis === axis).map((v) => (axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2));
        ghost = { cellId: input.armed.cellId, axis, g: placeGhost(c, axis, axis === "x" ? p.x : p.y, snaps, input.wall) };
      }
    }
    if (was || ghost) drawGhost();
  }

  function drawOverlay(labels: { id: string; x: number; y: number }[]) {
    overlay.replaceChildren();
    if (!input) return;
    const sel = input.selection;
    if (inset || sel?.kind !== "cell") return;
    const at = labels.find((l) => l.id === sel.id);
    if (!at) return;
    const armedAxis = input.armed?.cellId === sel.id ? input.armed.axis : null;
    const btn = (axis: Axis, name: string, label: string) =>
      h(
        "button",
        {
          type: "button",
          class: armedAxis === axis ? "sb on" : "sb",
          "aria-label": label,
          title: label,
          "aria-pressed": String(armedAxis === axis),
          onClick: (e: Event) => {
            e.stopPropagation();
            events.arm(sel.id, armedAxis === axis ? null : axis);
          },
        },
        icon(name, 16),
      );
    const box = h("div", { class: "arm" }, btn("x", "addV", "Add a divider front to back"), btn("y", "addH", "Add a divider left to right"));
    box.style.left = `${at.x}px`;
    box.style.top = `${at.y + 9}px`;
    overlay.append(box);
  }

  // ---- interaction -------------------------------------------------------- //

  /** mm moved since the drag started; 0 until the pointer has moved a few px (a click selects only). */
  const dragDelta = (e: PointerEvent) => {
    if (!drag) return 0;
    const px = (drag.axis === "x" ? 1 : -1) * ((drag.axis === "x" ? e.clientX : e.clientY) - drag.start);
    if (Math.abs(px) >= DRAG_PX) drag.moved = true;
    return drag.moved ? px / k : 0;
  };
  svg.addEventListener("pointermove", (e) => {
    if (drag) {
      events.drag(dragDelta(e), false);
      return;
    }
    if (inset) return;
    lastPointer = toMm(e);
    shift = e.shiftKey;
    if (input?.armed) updateGhost();
  });
  svg.addEventListener("pointerleave", () => {
    lastPointer = null;
    if (ghost) updateGhost();
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    events.drag(dragDelta(e), true);
    drag = null;
    justDragged = true;
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("click", (e) => {
    // A drag ends with a click on the svg; it must not change the selection.
    if (justDragged) {
      justDragged = false;
      return;
    }
    if (inset) return;
    const target = e.target as Element;
    if (target.closest("[data-div]")) return;
    const cellId = target.closest("[data-cell]")?.getAttribute("data-cell");
    if (!cellId) return events.select(null);
    const armed = input?.armed;
    if (armed && armed.cellId === cellId) {
      if (ghost && ghost.cellId === cellId && ghost.g.ok) events.place(cellId, ghost.axis, ghost.g.u);
      return;
    }
    events.select({ kind: "cell", id: cellId });
  });
  const onShift = (e: KeyboardEvent) => {
    if (e.key !== "Shift" || shift === e.shiftKey) return;
    shift = e.shiftKey;
    if (input?.armed) updateGhost();
  };
  document.addEventListener("keydown", onShift);
  document.addEventListener("keyup", onShift);
  // The wheel zooms about the pointer: the mm under it stays under it.
  scroller.addEventListener(
    "wheel",
    (e) => {
      if (inset || !input) return;
      e.preventDefault();
      const next = wheelZoom(zoom, e.deltaY);
      if (next === zoom) return;
      const at = toMm(e);
      zoom = next;
      draw();
      const r = svg.getBoundingClientRect();
      scroller.scrollLeft += r.left + X(at.x) - e.clientX;
      scroller.scrollTop += r.top + Y(at.y) - e.clientY;
    },
    { passive: false },
  );
  new ResizeObserver(() => draw()).observe(scroller);

  return {
    /** Show nothing (a design with no layout to draw). */
    clear() {
      input = undefined;
      ghost = null;
      svg.replaceChildren();
      overlay.replaceChildren();
    },
    render(next: PlanInput) {
      input = next;
      if (!next.armed) ghost = null;
      draw();
      if (next.armed) updateGhost();
    },
    fit() {
      zoom = 1;
      draw();
    },
    /** Show small and read-only (another view is the main one), or back in full. */
    setInset(on: boolean) {
      if (on === inset) return;
      if (on) scrollKept = { left: scroller.scrollLeft, top: scroller.scrollTop };
      inset = on;
      ghost = null;
      draw();
      if (!on) {
        scroller.scrollLeft = scrollKept.left;
        scroller.scrollTop = scrollKept.top;
      }
    },
  };
}
