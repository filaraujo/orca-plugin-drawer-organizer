// 2D top view of the tray, the view's lower layer, drawn in plan px (front at
// the bottom; at Top, plan px are screen px):
// - click a compartment to select it; two icons under its size arm placement
//   of a new divider: a ghost follows the mouse (snaps to the centre and to
//   dividers within 4 mm, Shift flips it, orange when a part would be under
//   5 mm); a click places it
// - drag a divider to move it; click one to select it
// - every tile its own piece: a white gap along each seam, each tile walled
//   all round except along a forced floor seam (ticks mark its ends); tile
//   tints and ids, grey finger notches, bare "H40" custom heights, ruler
//   strips on the front and left edges
// - exploded, the pieces slide apart and everything on a tile moves with it
// - read-only unless the view is at rest at Top (`editable`)
import type { Axis, Compartment, GeneratedDivider, Rect } from "../core/index.js";
import { capture, h, icon, s } from "./dom.js";
import { mm } from "./format.js";
import type { Exploded, ExplodedTile } from "./pieces.js";
import { placeGhost, type Ghost } from "./placement.js";
import { SEAM_GAP_PX, forcedTicks, tilePiece, type Box, type ForcedSeam } from "./tileshape.js";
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
  forcedSeams: ForcedSeam[];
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
/** Dividers and walls, px. */
const DIV_PX = 3;
/** The placing ghost, px. */
const GHOST_PX = 6;
/** Finger notch section of a divider; on a selected divider. */
const NOTCH = "#C3C9D0";
const NOTCH_SEL = "#9CCFC9";
/** Selected divider's end handles, px. */
const HANDLE_PX = 8;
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
    const whole = { id: "", region: { x0: 0, y0: 0, x1: w, y1: d }, outer: { left: true, right: true, front: true, back: true }, dx: 0, dy: 0 };
    // Every tile its own piece, assembled or apart: pulled in by half the seam gap on each cut edge.
    const pieces = (ex.tiles.length ? ex.tiles : [whole]).map((t) => ({ t, ...tilePiece(t, input!.forcedSeams, X, Y, { radius: r, stroke: DIV_PX }) }));
    const box = (b: Box) => ({ x: b.l, y: b.t, width: Math.max(b.r - b.l, 0), height: Math.max(b.b - b.t, 0) });

    // Ground: each tile's share of the drawer (the gap is drawn over it)
    for (const { t } of pieces) {
      const g = t.region;
      out.push(s("path", { d: roundRect(X(g.x0 + t.dx), Y(g.y1 + t.dy), (g.x1 - g.x0) * k, (g.y1 - g.y0) * k, radii(t, r)), fill: "#fff", "data-drawer": "" }));
    }

    // Tile tints and ids; outlines (hovered, too large) go on top of the walls later.
    const outlines: SVGElement[] = [];
    for (const t of input.tiles) {
      const p = pieces.find((x) => x.t.id === t.id);
      if (!p) continue;
      const b = p.drawn;
      out.push(s("path", { d: roundRect(b.l, b.t, b.r - b.l, b.b - b.t, radii(p.t, r)), fill: t.color.tint, class: "tint" }));
      out.push(s("text", { x: b.r - DIV_PX - 8, y: b.b - DIV_PX - 8, "text-anchor": "end", class: "tile-id" }, t.id));
      const edge = !t.fits ? ORANGE : input.hiTile === t.id ? t.color.dot : null;
      if (edge) {
        const o = box({ l: b.l + 1.5, t: b.t + 1.5, r: b.r - 1.5, b: b.b - 1.5 });
        outlines.push(s("rect", { ...o, fill: "none", stroke: edge, "stroke-width": 3, class: "nohit" }));
      }
    }

    // Compartments: hit areas (they run on under the gap: it blocks nothing)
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

    // Dividers; a seam divider has no line of its own (the gap and both tiles' walls show it).
    const overlays: SVGElement[] = [];
    const heightTags: SVGElement[] = [];
    const hits: SVGElement[] = [];
    /** From a seam's centreline to the centre of the wall on `side` of it (−1: left / front), px. */
    const wallPx = (vertical: boolean, side: -1 | 1) => (vertical ? side : -side) * (SEAM_GAP_PX / 2 + DIV_PX / 2);
    const nudge = <L extends { x1: number; x2: number; y1: number; y2: number }>(l: L, vertical: boolean, px: number): L =>
      vertical ? { ...l, x1: l.x1 + px, x2: l.x2 + px } : { ...l, y1: l.y1 + px, y2: l.y2 + px };
    const handles = (ps: { a: number; b: number; l: { x1: number; y1: number; x2: number; y2: number } }[]) => {
      if (!ps.length) return;
      const first = ps.reduce((p, q) => (q.a < p.a ? q : p));
      const last = ps.reduce((p, q) => (q.b > p.b ? q : p));
      for (const [hx, hy] of [[first.l.x1, first.l.y1], [last.l.x2, last.l.y2]]) {
        overlays.push(s("rect", { x: hx - HANDLE_PX / 2, y: hy - HANDLE_PX / 2, width: HANDLE_PX, height: HANDLE_PX, class: "handle" }));
      }
    };
    for (const v of input.dividers) {
      const sel = input.selection?.kind === "divider" && input.selection.id === v.id;
      const vertical = v.axis === "x";
      const c = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      const [a, b] = vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      const withLine = (p: { a: number; b: number; dx: number; dy: number }) => ({ ...p, l: lineAt(vertical, c, p.a, p.b, p.dx, p.dy) });
      const parts = lineParts(vertical, c, a, b).map(withLine);
      /** A seam divider's parts on one side of the seam, each on its tile's wall there. */
      const wallParts = (side: -1 | 1) =>
        ex
          .pieces(vertical ? { x: side < 0 ? c - 0.01 : c, y: a, w: 0.01, d: b - a } : { x: a, y: side < 0 ? c - 0.01 : c, w: b - a, d: 0.01 })
          .map((p) => withLine(vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }))
          .map((p) => ({ ...p, l: nudge(p.l, vertical, wallPx(vertical, side)) }));
      for (const { l } of parts) {
        if (!v.seam) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
        const hit = s("line", { ...l, class: `dv-hit ${v.axis}`, "data-div": v.id });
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
      if (sel) {
        // Teal, with square handles on its two ends. A seam divider: along the gap's centre; apart, on each tile's wall.
        const lines = !v.seam ? [parts] : split ? [wallParts(-1), wallParts(1)] : [parts];
        for (const ps of lines) {
          if (v.seam) for (const { l } of ps) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit" }));
          handles(ps);
        }
      }
      const mid = (a + b) / 2;
      /** Plan px of a drawer point, through the tile holding it. */
      const at = (along: number, side = 0) => {
        const [x, y] = vertical ? [c + side * 0.005, along] : [along, c + side * 0.005];
        const [dx, dy] = ex.offsetAt(x, y);
        return vertical ? { x: X(c + dx), y: Y(along + dy) } : { x: X(along + dx), y: Y(c + dy) };
      };
      if (v.effectiveNotch) {
        // The notch section of the wall, light grey; a seam divider's on both tiles' walls.
        const n = v.effectiveNotch.width * k;
        for (const side of v.seam ? ([-1, 1] as const) : ([0] as const)) {
          const m = at(mid, side);
          const off = side ? wallPx(vertical, side) : 0;
          const r = vertical ? { x: m.x + off - DIV_PX / 2, y: m.y - n / 2, width: DIV_PX, height: n } : { x: m.x - n / 2, y: m.y + off - DIV_PX / 2, width: n, height: DIV_PX };
          overlays.push(s("rect", { ...r, fill: sel ? NOTCH_SEL : NOTCH, class: "nohit" }));
        }
      }
      if (v.height !== undefined) {
        // Bare "H40": above a left-to-right divider, right of a front-to-back one; clear of the line and the notch.
        const m = at(mid);
        const pos = vertical ? { x: m.x + DIV_PX / 2 + 4.5, y: m.y, "text-anchor": "start" } : { x: m.x, y: m.y - 11, "text-anchor": "middle" };
        heightTags.push(s("text", { ...pos, class: "hlbl" }, s("tspan", { class: "hlbl-h" }, "H"), s("tspan", { class: "hlbl-v" }, mm(v.effectiveHeight))));
      }
    }

    // The seam gaps, white over everything below; then each tile's wall, same weight as the dividers.
    for (const p of pieces) for (const g of p.strips) out.push(s("rect", { ...box(g), fill: "#fff", class: "nohit" }));
    for (const p of pieces) out.push(s("path", { d: p.wall, fill: "none", stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
    // Forced floor seams: open edges; assembled, a tick across the gap at each end.
    if (!split) {
      for (const f of input.forcedSeams) {
        for (const l of forcedTicks(f, input.size, X, Y, DIV_PX, input.forcedSeams)) out.push(s("line", { ...l, stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
      }
    }
    out.push(...outlines, ...overlays, ...heightTags, ...hits);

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
      const g = s("g", { class: `lbl${fits || sel ? "" : " small"}${sel ? " sel" : ""}`, "data-cell": c.id });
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
      ghostLayer.append(s("line", { ...lineAt(vertical, g.centre, p.a, p.b, p.dx, p.dy), stroke: col, "stroke-width": GHOST_PX, opacity: 0.7 }));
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
