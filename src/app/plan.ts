// 2D top view of the tray, edited in place:
// - hover a compartment: (+) on each edge adds a divider through its middle
//   (top/bottom edge → left|right divider, left/right edge → front/back divider)
// - drag a divider to move it; click it for a chip with its value, seam
//   override (auto / on / off) and ×
// - forced floor seams (through compartments larger than the bed) are dashed
// - click a compartment for a chip with equal-part splits
import type { Axis, Compartment, DividerBox, GeneratedDivider, NotchOverride, Position, SeamMode } from "../core/index.js";

export type Selection = { kind: "cell" | "divider"; id: string } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  compartments: Compartment[];
  /** `seam`: the divider carries a seam now (auto or on). */
  dividers: GeneratedDivider[];
  /** Forced floor seams, drawn as dashed lines. */
  forcedSeams: { axis: Axis; position: number; span: [number, number] }[];
  /** Tile outlines (insert coordinates) with their colours; none for a single tile. */
  tiles: { id: string; x: number; y: number; w: number; d: number; color: string; fits: boolean }[];
  /** How each divider is placed (mm or ratio), for its value chip. */
  positions: Map<string, Position>;
  selection: Selection;
}

export interface PlanEvents {
  select(sel: Selection): void;
  /** A divider drag begins; `drag` calls follow until `done`. */
  dragStart(divider: DividerBox): void;
  /** Divider moved `deltaMm` along its axis since the drag started. */
  drag(deltaMm: number, done: boolean): void;
  add(cellId: string, axis: Axis): void;
  equal(cellId: string, axis: Axis, parts: number): void;
  move(dividerId: string, at: Position): void;
  remove(dividerId: string): void;
  seam(dividerId: string, mode: SeamMode): void;
  /** Height override in mm; undefined clears it (back to the design default). */
  height(dividerId: string, mm: number | undefined): void;
  /** Finger notch on (with its own overrides, {} for none) or off (undefined). */
  notch(dividerId: string, notch: NotchOverride | undefined): void;
}

const NS = "http://www.w3.org/2000/svg";
const PAD = 10;

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

function html<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, string> = {},
  cls = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  if (cls) e.className = cls;
  return e;
}

export function createPlan(host: HTMLElement, events: PlanEvents) {
  const svg = svgEl("svg", { class: "plan" });
  const overlay = html("div", {}, "plan-overlay");
  host.append(svg, overlay);

  let input: PlanInput | undefined;
  let hovered: string | null = null;
  let drag: { divider: DividerBox; startMm: number; scale: number } | null = null;
  let justDragged = false;

  // Top view: x to the right, y (toward the back of the drawer) up the screen.
  const flipY = (y: number) => (input ? input.size.d - y : 0);

  /** Tray mm → px inside the host element. */
  function toScreen(x: number, y: number) {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const p = new DOMPoint(x, flipY(y)).matrixTransform(ctm);
    const r = host.getBoundingClientRect();
    return { x: p.x - r.left, y: p.y - r.top };
  }

  /** Pointer → tray mm. */
  function toTray(e: PointerEvent) {
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: -1, y: -1 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: flipY(p.y) };
  }

  const along = (v: DividerBox, e: PointerEvent, scale: number) =>
    v.axis === "x" ? e.clientX * scale : -e.clientY * scale;

  // ---- svg ---------------------------------------------------------------- //

  function drawSvg() {
    if (!input) return;
    const { w, d } = input.size;
    svg.setAttribute("viewBox", `${-PAD} ${-PAD} ${w + 2 * PAD} ${d + 2 * PAD}`);
    svg.replaceChildren(svgEl("rect", { class: "tray", x: 0, y: 0, width: w, height: d, rx: input.cornerRadius }));

    const fontSize = Math.max(Math.min(w, d) / 28, 3);
    for (const c of input.compartments) {
      const sel = input.selection?.kind === "cell" && input.selection.id === c.id;
      const r = svgEl("rect", {
        class: `cell${sel ? " selected" : ""}${hovered === c.id ? " hover" : ""}`,
        x: c.x,
        y: flipY(c.y + c.d),
        width: c.w,
        height: c.d,
        "data-id": c.id,
      });
      r.addEventListener("click", (e) => {
        e.stopPropagation();
        events.select({ kind: "cell", id: c.id });
      });
      svg.appendChild(r);
      const label = `${c.w.toFixed(1)} × ${c.d.toFixed(1)}`;
      if (c.w > label.length * fontSize * 0.55 && c.d > fontSize * 1.4) {
        const t = svgEl("text", { class: "label", x: c.x + c.w / 2, y: flipY(c.y + c.d / 2), "font-size": fontSize });
        t.textContent = label;
        svg.appendChild(t);
      }
    }

    for (const f of input.forcedSeams) {
      const [a, b] = f.span;
      const line =
        f.axis === "x"
          ? { x1: f.position, x2: f.position, y1: flipY(a), y2: flipY(b) }
          : { x1: a, x2: b, y1: flipY(f.position), y2: flipY(f.position) };
      svg.appendChild(svgEl("line", { class: "forced-seam", ...line }));
    }

    // Tile outlines sit above compartments; pointer events pass through them.
    for (const t of input.tiles) {
      svg.appendChild(
        svgEl("rect", {
          class: `tile${t.fits ? "" : " too-large"}`,
          x: t.x + 0.6,
          y: flipY(t.y + t.d) + 0.6,
          width: Math.max(t.w - 1.2, 0),
          height: Math.max(t.d - 1.2, 0),
          stroke: t.fits ? t.color : "",
        }),
      );
      const tag = svgEl("text", {
        class: "tile-id",
        x: t.x + fontSize * 0.5,
        y: flipY(t.y + t.d) + fontSize * 1.2,
        "font-size": fontSize,
        fill: t.color,
      });
      tag.textContent = t.id;
      svg.appendChild(tag);
    }

    for (const v of input.dividers) {
      const sel = input.selection?.kind === "divider" && input.selection.id === v.id;
      const mode = v.seamMode === "auto" ? "" : ` seam-${v.seamMode}`;
      svg.appendChild(
        svgEl("rect", {
          class: `divider${v.seam ? " seam" : ""}${mode}${sel ? " selected" : ""}`,
          x: v.x,
          y: flipY(v.y + v.d),
          width: v.w,
          height: v.d,
        }),
      );
      // Finger notch: a gap in the divider's middle, as wide as the notch.
      if (v.effectiveNotch) {
        const n = v.effectiveNotch.width;
        svg.appendChild(
          svgEl(
            "rect",
            v.axis === "x"
              ? { class: "notch", x: v.x, y: flipY(v.y + v.d / 2 + n / 2), width: v.w, height: n }
              : { class: "notch", x: v.x + v.w / 2 - n / 2, y: flipY(v.y + v.d), width: n, height: v.d },
          ),
        );
      }
      // Grab area wider than the 1.6 mm wall.
      const grow = Math.max(fontSize * 0.8, v.axis === "x" ? v.w : v.d);
      const hit =
        v.axis === "x"
          ? { x: v.x + v.w / 2 - grow / 2, y: flipY(v.y + v.d), width: grow, height: v.d }
          : { x: v.x, y: flipY(v.y + v.d / 2 + grow / 2), width: v.w, height: grow };
      const handle = svgEl("rect", { class: `handle ${v.axis}`, "data-id": v.id, ...hit });
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        try {
          svg.setPointerCapture(e.pointerId); // the svg survives re-renders
        } catch {
          // synthetic pointers can't be captured; moves still reach the svg
        }
        const ctm = svg.getScreenCTM();
        const scale = ctm ? 1 / ctm.a : 1; // mm per px
        drag = { divider: v, startMm: along(v, e, scale), scale };
        events.select({ kind: "divider", id: v.id });
        events.dragStart(v);
      });
      handle.addEventListener("click", (e) => e.stopPropagation());
      svg.appendChild(handle);
    }
  }

  // ---- overlay: (+) buttons and chips -------------------------------------- //

  function drawOverlay() {
    overlay.replaceChildren();
    if (!input) return;

    const cell = input.compartments.find((c) => c.id === hovered);
    if (cell && !drag) {
      const add = (x: number, y: number, axis: Axis, title: string) => {
        const p = toScreen(x, y);
        const b = html("button", { textContent: "+", title }, "plus");
        b.style.left = `${p.x}px`;
        b.style.top = `${p.y}px`;
        b.addEventListener("click", (e) => {
          e.stopPropagation();
          events.add(cell.id, axis);
        });
        overlay.appendChild(b);
      };
      const midX = cell.x + cell.w / 2;
      const midY = cell.y + cell.d / 2;
      add(midX, cell.y + cell.d, "x", "Add a left | right divider");
      add(midX, cell.y, "x", "Add a left | right divider");
      add(cell.x, midY, "y", "Add a front / back divider");
      add(cell.x + cell.w, midY, "y", "Add a front / back divider");
    }

    const sel = input.selection;
    if (sel?.kind === "divider") {
      const v = input.dividers.find((x) => x.id === sel.id);
      const at = input.positions.get(sel.id);
      if (v && at) overlay.appendChild(dividerChip(v, at));
    } else if (sel?.kind === "cell") {
      const c = input.compartments.find((x) => x.id === sel.id);
      if (c) overlay.appendChild(cellChip(c));
    }
  }

  function place(chip: HTMLElement, x: number, y: number) {
    const p = toScreen(x, y);
    chip.style.left = `${p.x}px`;
    chip.style.top = `${p.y}px`;
    chip.addEventListener("click", (e) => e.stopPropagation());
    chip.addEventListener("pointerdown", (e) => e.stopPropagation());
    return chip;
  }

  function dividerChip(v: GeneratedDivider, at: Position) {
    const chip = html("div", {}, "chip");
    const isMm = "mm" in at;
    const value = html("input", {
      type: "number",
      step: "0.5",
      value: String(+(isMm ? v.u : (v.u / v.free) * 100).toFixed(2)),
      title: v.axis === "x" ? "Width of the compartment to the left" : "Depth of the compartment in front",
    });
    const unit = html("select", { title: "mm or % of the space" });
    unit.append(html("option", { value: "mm", textContent: "mm" }), html("option", { value: "pct", textContent: "%" }));
    unit.value = isMm ? "mm" : "pct";
    const commit = () => {
      const n = Number(value.value);
      if (!Number.isFinite(n)) return;
      events.move(v.id, unit.value === "mm" ? { mm: n } : { ratio: n / 100 });
    };
    value.addEventListener("change", commit);
    value.addEventListener("keydown", (e) => e.stopPropagation()); // Delete edits the number
    unit.addEventListener("change", () => {
      // Same place, other unit.
      value.value = String(+(unit.value === "mm" ? v.u : (v.u / v.free) * 100).toFixed(2));
      commit();
    });
    const seam = html("select", { title: "Seam on this divider: auto lets the splitter decide" });
    seam.append(
      html("option", { value: "auto", textContent: `seam: auto (${v.seam ? "yes" : "no"})` }),
      html("option", { value: "on", textContent: "seam: on" }),
      html("option", { value: "off", textContent: "seam: off" }),
    );
    seam.value = v.seamMode;
    seam.addEventListener("change", () => events.seam(v.id, seam.value as SeamMode));
    const height = html(
      "input",
      {
        type: "number",
        step: "1",
        value: v.height === undefined ? "" : String(v.height),
        placeholder: `h ${+v.effectiveHeight.toFixed(1)}`,
        title: "Height in mm from the tray bottom; empty uses the design default",
      },
      "height",
    );
    height.addEventListener("change", () => {
      const raw = height.value.trim();
      const n = Number(raw);
      if (raw === "") events.height(v.id, undefined);
      else if (Number.isFinite(n)) events.height(v.id, n);
    });
    height.addEventListener("keydown", (e) => e.stopPropagation());
    const remove = html("button", { textContent: "×", title: "Remove divider (Delete)" }, "remove");
    remove.addEventListener("click", () => events.remove(v.id));
    chip.append(value, unit, height, ...notchControls(v), seam, remove);
    return place(chip, v.x + v.w / 2, v.y + v.d / 2);
  }

  /** Notch toggle; when on, width (mm) and depth (%) overrides, empty = design default. */
  function notchControls(v: GeneratedDivider) {
    const toggle = html("input", { type: "checkbox" });
    toggle.checked = !!v.notch;
    const label = html("label", { title: "Finger notch: a U cut in the middle of the divider's top" }, "notch");
    label.append(toggle, document.createTextNode("notch"));
    toggle.addEventListener("change", () => events.notch(v.id, toggle.checked ? {} : undefined));
    if (!v.notch || !v.effectiveNotch) return [label];
    const override = v.notch;
    const size = (value: number | undefined, placeholder: string, title: string) => {
      const box = html("input", { type: "number", step: "1", value: value === undefined ? "" : String(value), placeholder, title }, "notch-size");
      box.addEventListener("keydown", (e) => e.stopPropagation());
      return box;
    };
    const width = size(override.width, `w ${+v.effectiveNotch.width.toFixed(1)}`, "Notch width in mm; empty uses the design default");
    const pct = (v.effectiveNotch.depth / v.effectiveHeight) * 100;
    const depth = size(
      override.depthRatio === undefined ? undefined : +(override.depthRatio * 100).toFixed(2),
      `${+pct.toFixed(0)}%`,
      "Notch depth in % of the divider's height; empty uses the design default",
    );
    const commit = () => {
      const read = (box: HTMLInputElement) => (box.value.trim() === "" ? undefined : Number(box.value));
      const w = read(width);
      const dp = read(depth);
      if ((w !== undefined && !Number.isFinite(w)) || (dp !== undefined && !Number.isFinite(dp))) return;
      const next: NotchOverride = {};
      if (w !== undefined) next.width = w;
      if (dp !== undefined) next.depthRatio = dp / 100;
      events.notch(v.id, next);
    };
    width.addEventListener("change", commit);
    depth.addEventListener("change", commit);
    return [label, width, depth];
  }

  function cellChip(c: Compartment) {
    const chip = html("div", {}, "chip");
    for (const axis of ["x", "y"] as const) {
      chip.append(html("span", { textContent: axis === "x" ? "↔" : "↕", title: axis === "x" ? "Left | right" : "Front / back" }, "axis"));
      for (const n of [2, 3, 4]) {
        const b = html("button", { textContent: `÷${n}`, title: `${n} equal parts` });
        b.addEventListener("click", () => events.equal(c.id, axis, n));
        chip.append(b);
      }
    }
    return place(chip, c.x + c.w / 2, c.y + c.d / 2);
  }

  // ---- interaction -------------------------------------------------------- //

  svg.addEventListener("pointermove", (e) => {
    if (drag) {
      events.drag(along(drag.divider, e, drag.scale) - drag.startMm, false);
      return;
    }
    if (!input) return;
    const p = toTray(e);
    // A little slack around each compartment so the edge (+) stays reachable.
    const slack = 6 * (svg.getScreenCTM() ? 1 / svg.getScreenCTM()!.a : 1);
    const over = input.compartments.find(
      (c) => p.x >= c.x - slack && p.x <= c.x + c.w + slack && p.y >= c.y - slack && p.y <= c.y + c.d + slack,
    );
    const id = over?.id ?? null;
    if (id !== hovered) {
      hovered = id;
      drawSvg();
      drawOverlay();
    }
  });
  host.addEventListener("pointerleave", (e) => {
    if (overlay.contains(e.relatedTarget as Node)) return;
    if (hovered) {
      hovered = null;
      drawSvg();
      drawOverlay();
    }
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    events.drag(along(drag.divider, e, drag.scale) - drag.startMm, true);
    drag = null;
    justDragged = true;
  };
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("click", () => {
    // A drag ends with a click on the svg; it must not clear the selection.
    if (justDragged) justDragged = false;
    else events.select(null);
  });
  document.addEventListener("keydown", (e) => {
    // Only when nothing else has focus, or focus is on the plan itself (not its chip inputs).
    const t = e.target as Node;
    const onPlan = t === document.body || t === document.documentElement || (host.contains(t) && !overlay.contains(t));
    if (!onPlan) return;
    const sel = input?.selection;
    if (sel?.kind === "divider" && (e.key === "Delete" || e.key === "Backspace")) events.remove(sel.id);
    if (e.key === "Escape") events.select(null);
  });
  new ResizeObserver(() => drawOverlay()).observe(host);

  return {
    render(next: PlanInput) {
      input = next;
      if (hovered && !next.compartments.some((c) => c.id === hovered)) hovered = null;
      drawSvg();
      drawOverlay();
    },
  };
}
