// 2D top view of the tray, the view's lower layer, drawn in plan px (front at
// the bottom; at Top, plan px are screen px):
// - click a compartment to select it; two icons under its size arm placement
//   of a new divider: a ghost follows the mouse (snaps to the centre and to
//   dividers within 4 mm, Shift flips it, orange when a part would be under
//   5 mm); a click places it
// - drag a divider to move it; click one to select it
// - tile tints and ids, double orange tile seams, dashed forced floor seams,
//   hollow finger notches, "H40" custom heights, ruler strips on the front and
//   left edges
// - exploded, it splits along the tile seams: each tile its own outline, and
//   everything on a tile moves with it
// - read-only unless the view is at rest at Top (`editable`)
import type { Axis, Compartment, GeneratedDivider, Rect } from "../core/index.js";
import { capture, h, icon, s } from "./dom.js";
import { mm } from "./format.js";
import type { Exploded, ExplodedTile } from "./pieces.js";
import { placeGhost, type Ghost } from "./placement.js";
import type { TileColor } from "./tiles.js";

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
  /** A divider drag begins; `drag` calls follow until `done`. */
  dragStart(divider: GeneratedDivider): void;
  /** Divider moved `deltaMm` along its axis since the drag started. */
  drag(deltaMm: number, done: boolean): void;
  /** Arm (or with null, disarm) placing a divider in a compartment. */
  arm(cellId: string, axis: Axis | null): void;
  /** Place a divider: `u` is the first part's inner length (mm). */
  place(cellId: string, axis: Axis, u: number): void;
}

const INK = "#2A3038";
const TEAL = "#0B7A70";
const ORANGE = "#C2410C";
const DIV_PX = 6;
/** A divider drag starts once the pointer has moved this far, px. */
const DRAG_PX = 3;
/** Ruler strips (plan front and left edges; the model's height in 3D): gap from the edge and thickness, px. */
export const STRIP_GAP = 10;
export const STRIP_PX = 22;

/** SVG path of a rectangle with its own radius at each corner: top-left, top-right, bottom-right, bottom-left. */
function roundRect(x: number, y: number, w: number, hgt: number, [tl, tr, br, bl]: number[]) {
  return `M${x + tl} ${y}H${x + w - tr}${tr ? `A${tr} ${tr} 0 0 1 ${x + w} ${y + tr}` : ""}V${y + hgt - br}${br ? `A${br} ${br} 0 0 1 ${x + w - br} ${y + hgt}` : ""}H${x + bl}${bl ? `A${bl} ${bl} 0 0 1 ${x} ${y + hgt - bl}` : ""}V${y + tl}${tl ? `A${tl} ${tl} 0 0 1 ${x + tl} ${y}` : ""}Z`;
}

/** Elements that are the drawer: dragging on them edits, never orbits. */
export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], .arm";

export function createPlan(host: HTMLElement, events: PlanEvents) {
  const svg = s("svg", { class: "plan" });
  const overlay = h("div", { class: "plan-overlay" });
  host.append(svg, overlay);

  let input: PlanInput | undefined;
  let frame: PlanFrame | undefined;
  let k = 1; // px per mm
  let drag: { start: number; axis: Axis; moved: boolean } | null = null;
  let justDragged = false;
  let ghost: { cellId: string; axis: Axis; g: Ghost } | null = null;
  let lastPointer: { x: number; y: number } | null = null;
  let shift = false;
  const ghostLayer = s("g", { class: "ghost" });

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
  /** A line's parts, one per tile it crosses, each with its tile's shift. */
  const lineParts = (vertical: boolean, at: number, a: number, b: number) =>
    frame!.exploded
      .pieces(vertical ? { x: at - 0.01, y: a, w: 0.02, d: b - a } : { x: a, y: at - 0.01, w: b - a, d: 0.02 })
      .map((p) => (vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }));
  /** A compartment's extent across a line through it: front to back for a vertical line, left to right otherwise. */
  const across = (c: Rect, vertical: boolean): [number, number] => (vertical ? [c.y, c.y + c.d] : [c.x, c.x + c.w]);
  const lineAt = (vertical: boolean, at: number, a: number, b: number, dx: number, dy: number) =>
    vertical ? { x1: X(at + dx), x2: X(at + dx), y1: Y(a + dy), y2: Y(b + dy) } : { x1: X(a + dx), x2: X(b + dx), y1: Y(at + dy), y2: Y(at + dy) };

  function draw() {
    if (!input || !frame) return;
    const { w, d } = input.size;
    const ex = frame.exploded;
    const split = ex.split;
    k = frame.k;
    svg.setAttribute("width", String(frame.width));
    svg.setAttribute("height", String(frame.height));
    svg.setAttribute("viewBox", `0 0 ${frame.width} ${frame.height}`);
    svg.classList.toggle("locked", !frame.editable);
    svg.style.setProperty("--lbl", String(frame.labelOpacity));
    const out: SVGElement[] = [];
    const r = Math.min(input.cornerRadius * k, 10);
    /** Corner radii of a tile: rounded only at the insert's own corners. */
    const radii = ({ outer: o }: Pick<ExplodedTile, "outer">, rad: number) =>
      [o.left && o.back, o.right && o.back, o.right && o.front, o.left && o.front].map((round) => (round ? rad : 0));
    const whole = { outer: { left: true, right: true, front: true, back: true } };

    // Ground: the whole insert, or each tile apart
    if (!split) out.push(s("rect", { x: X(0), y: Y(d), width: w * k, height: d * k, rx: r, fill: "#fff", "data-drawer": "" }));
    else
      for (const t of ex.tiles) {
        const f = t.footprint;
        out.push(s("path", { d: roundRect(X(f.x + t.dx), Y(f.y + f.d + t.dy), f.w * k, f.d * k, radii(t, r)), fill: "#fff", "data-drawer": "" }));
      }

    // Tile tints; outlines (hovered, too large) go on top of the walls later.
    const outlines: SVGElement[] = [];
    for (const t of input.tiles) {
      const et = ex.tiles.find((x) => x.id === t.id);
      const [dx, dy] = et ? [et.dx, et.dy] : [0, 0];
      const rect = { x: X(t.x + dx), y: Y(t.y + t.d + dy), width: t.w * k, height: t.d * k };
      out.push(s("rect", { ...rect, fill: t.color.tint, class: "tint" }));
      out.push(s("text", { x: X(t.x + t.w + dx) - 8, y: Y(t.y + dy) - 8, "text-anchor": "end", class: "tile-id", fill: t.color.ink }, t.id));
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
      for (const p of ex.pieces(c)) {
        out.push(
          s("rect", {
            class: `cmp${sel ? " selected" : ""}${armed ? " armed" : ""}`,
            x: X(p.x + p.dx),
            y: Y(p.y + p.d + p.dy),
            width: p.w * k,
            height: p.d * k,
            "data-cell": id,
          }),
        );
      }
    }

    // Split preview
    if (input.preview) {
      const { cell: c, axis, centres } = input.preview;
      const vertical = axis === "x";
      for (const at of centres) {
        for (const p of lineParts(vertical, at, ...across(c, vertical))) {
          out.push(s("line", { ...lineAt(vertical, at, p.a, p.b, p.dx, p.dy), stroke: TEAL, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" }));
        }
      }
    }

    // Forced floor seams: apart, the gap shows the cut
    if (!split) {
      for (const f of input.forcedSeams) {
        const [a, b] = f.span;
        out.push(s("line", { ...lineAt(f.axis === "x", f.position, a, b, 0, 0), stroke: ORANGE, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" }));
      }
    }

    // Dividers
    const tags: SVGElement[] = [];
    const hits: SVGElement[] = [];
    for (const v of input.dividers) {
      // Apart, a seam divider is the cut itself: each tile's own outline shows it.
      if (v.seam && split) continue;
      const sel = input.selection?.kind === "divider" && input.selection.id === v.id;
      const vertical = v.axis === "x";
      const c = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      const [a, b] = vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      for (const p of lineParts(vertical, c, a, b)) {
        const seg = (off: number) => {
          const l = lineAt(vertical, c, p.a, p.b, p.dx, p.dy);
          return vertical ? { ...l, x1: l.x1 + off, x2: l.x2 + off } : { ...l, y1: l.y1 + off, y2: l.y2 + off };
        };
        if (v.seam && !sel) {
          const l = seg(0);
          out.push(s("rect", vertical ? { x: l.x1 - 3.5, y: l.y2, width: 7, height: (p.b - p.a) * k, fill: "#fff" } : { x: l.x1, y: l.y1 - 3.5, width: (p.b - p.a) * k, height: 7, fill: "#fff" }));
          out.push(s("line", { ...seg(-2.5), stroke: ORANGE, "stroke-width": 2 }));
          out.push(s("line", { ...seg(2.5), stroke: ORANGE, "stroke-width": 2 }));
        } else {
          out.push(s("line", { ...seg(0), stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
        }
        const hit = s("line", { ...seg(0), class: `dv-hit ${v.axis}`, "data-div": v.id });
        hit.addEventListener("pointerdown", (e) => {
          if (e.button !== 0 || !editable()) return;
          e.stopPropagation();
          capture(svg, e.pointerId);
          drag = { start: vertical ? e.clientX : e.clientY, axis: v.axis, moved: false };
          events.select({ kind: "divider", id: v.id });
          events.dragStart(v);
        });
        hits.push(hit);
      }
      const mid = (a + b) / 2;
      const [mdx, mdy] = vertical ? ex.offsetAt(c, mid) : ex.offsetAt(mid, c);
      const MX = (x: number) => X(x + mdx);
      const MY = (y: number) => Y(y + mdy);
      if (v.effectiveNotch) {
        const n = v.effectiveNotch.width * k;
        const notch = s(
          "rect",
          vertical ? { x: MX(c) - DIV_PX / 2, y: MY(mid) - n / 2, width: DIV_PX, height: n } : { x: MX(mid) - n / 2, y: MY(c) - DIV_PX / 2, width: n, height: DIV_PX },
        );
        notch.setAttribute("class", "notch");
        if (sel) notch.setAttribute("stroke", TEAL);
        tags.push(notch);
      }
      if (v.height !== undefined) {
        const text = `H${mm(v.effectiveHeight)}`;
        const tw = text.length * 6.4 + 8;
        const shift = v.effectiveNotch ? (v.effectiveNotch.width * k) / 2 + 14 : 0;
        const [tx, ty] = vertical ? [MX(c), MY(mid) - shift] : [MX(mid) + shift, MY(c)];
        tags.push(s("rect", { x: tx - tw / 2, y: ty - 8, width: tw, height: 16, rx: 4, class: "htag" }), s("text", { x: tx, y: ty + 0.5, class: "htag-t" }, text));
      }
    }

    // Outer wall, same weight as the dividers: the insert's, or each tile's apart
    const walls = split ? ex.tiles.map((t) => ({ f: t.footprint, dx: t.dx, dy: t.dy, t })) : [{ f: { x: 0, y: 0, w, d }, dx: 0, dy: 0, t: whole }];
    for (const { f, dx, dy, t } of walls) {
      out.push(
        s("path", {
          d: roundRect(
            X(f.x + dx) + DIV_PX / 2,
            Y(f.y + f.d + dy) + DIV_PX / 2,
            Math.max(f.w * k - DIV_PX, 0),
            Math.max(f.d * k - DIV_PX, 0),
            radii(t, Math.max(r - DIV_PX / 2, 0)),
          ),
          fill: "none",
          stroke: INK,
          "stroke-width": DIV_PX,
          class: "nohit",
        }),
      );
    }
    out.push(...outlines, ...tags, ...hits);

    // Compartment sizes
    const labels: { id: string; x: number; y: number }[] = [];
    for (const c of input.compartments) {
      const raw = input.raw.get(c.id);
      const sel = input.selection?.kind === "cell" && input.selection.id === c.id;
      const text = `${mm(c.w)} × ${mm(c.d)}`;
      const [dx, dy] = ex.offsetAt(c.x + c.w / 2, c.y + c.d / 2);
      const cx = X(c.x + c.w / 2 + dx);
      const cy = Y(c.y + c.d / 2 + dy) + (sel ? -11 : 0);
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

    out.push(...strips(w, d));
    out.push(ghostLayer);
    svg.replaceChildren(...out);
    drawGhost();
    drawOverlay(labels);
  }

  /** Ruler strips along the front and left edges (following the outer tiles), FRONT and the sizes in them. */
  function strips(w: number, d: number): SVGElement[] {
    const b = frame!.exploded.bounds;
    const L = X(b.x0);
    const R = X(b.x1);
    const F = Y(b.y0);
    const B = Y(b.y1);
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

  function drawGhost() {
    ghostLayer.replaceChildren();
    if (!input || !frame || !ghost || !editable()) return;
    const c = input.raw.get(ghost.cellId);
    if (!c) return;
    const { g, axis } = ghost;
    const vertical = axis === "x";
    const col = g.ok ? TEAL : ORANGE;
    for (const p of lineParts(vertical, g.centre, ...across(c, vertical))) {
      ghostLayer.append(s("line", { ...lineAt(vertical, g.centre, p.a, p.b, p.dx, p.dy), stroke: col, "stroke-width": DIV_PX, opacity: 0.7 }));
    }
    const text = vertical ? `${mm(g.parts[0])} | ${mm(g.parts[1])} mm` : `${mm(g.parts[1])} / ${mm(g.parts[0])} mm`;
    const tw = text.length * 6.4 + 12;
    const at = vertical ? { x: g.centre, y: c.y + c.d - 0.01 } : { x: c.x + 0.01, y: g.centre };
    const [dx, dy] = frame.exploded.offsetAt(at.x, at.y);
    const [lx, ly] = vertical ? [X(g.centre + dx) - tw / 2, Y(c.y + c.d + dy) + 10] : [X(c.x + dx) + 10, Y(g.centre + dy) - 10];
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
    if (!editable() || sel?.kind !== "cell") return;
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
    if (!editable()) return;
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
    if (!editable()) return;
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
    /** Where the view puts the plan. Redraws only when its geometry or editability changes. */
    setFrame(next: PlanFrame) {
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
        if (!next.editable) ghost = null;
        draw();
      } else if (was.labelOpacity !== next.labelOpacity) svg.style.setProperty("--lbl", String(next.labelOpacity));
    },
  };
}
