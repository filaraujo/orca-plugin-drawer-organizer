// 2D top view of the tray: click compartments/dividers, drag dividers.
import type { Compartment, DividerBox } from "../core/index.js";

export type Selection = { kind: "cell" | "divider"; id: string } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  compartments: Compartment[];
  dividers: DividerBox[];
  selection: Selection;
}

export interface PlanEvents {
  select(sel: Selection): void;
  /** A divider drag begins; moves follow until `done`. */
  dragStart(divider: DividerBox): void;
  /** Divider dragged by `deltaMm` along its axis since the drag started. */
  drag(divider: DividerBox, deltaMm: number, done: boolean): void;
}

const NS = "http://www.w3.org/2000/svg";
const PAD = 8;

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export function createPlan(host: HTMLElement, events: PlanEvents) {
  const svg = el("svg", { class: "plan" });
  host.appendChild(svg);
  let input: PlanInput | undefined;
  let drag: { divider: DividerBox; startMm: number; scale: number } | null = null;

  // Top view: x to the right, y (toward the back of the drawer) up.
  const toY = (y: number, h: number) => (input ? input.size.d - y - h : 0);

  function render(next: PlanInput) {
    input = next;
    const { w, d } = next.size;
    svg.setAttribute("viewBox", `${-PAD} ${-PAD} ${w + 2 * PAD} ${d + 2 * PAD}`);
    svg.replaceChildren();
    svg.appendChild(el("rect", { class: "tray", x: 0, y: 0, width: w, height: d, rx: next.cornerRadius }));

    const fontSize = Math.max(Math.min(w, d) / 28, 3);
    for (const c of next.compartments) {
      const selected = next.selection?.kind === "cell" && next.selection.id === c.id;
      const r = el("rect", {
        class: `cell${selected ? " selected" : ""}`,
        x: c.x,
        y: toY(c.y, c.d),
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
      // Only label compartments wide enough to hold the text.
      if (c.w > label.length * fontSize * 0.55 && c.d > fontSize * 1.4) {
        const t = el("text", {
          class: "label",
          x: c.x + c.w / 2,
          y: toY(c.y, c.d) + c.d / 2,
          "font-size": fontSize,
        });
        t.textContent = label;
        svg.appendChild(t);
      }
    }

    for (const v of next.dividers) {
      const selected = next.selection?.kind === "divider" && next.selection.id === v.id;
      // Hit area wider than the 1.6 mm wall so it is easy to grab.
      const grow = Math.max(fontSize * 0.6, v.axis === "x" ? v.w : v.d);
      const hit =
        v.axis === "x"
          ? { x: v.x + v.w / 2 - grow / 2, y: toY(v.y, v.d), width: grow, height: v.d }
          : { x: v.x, y: toY(v.y + v.d / 2 - grow / 2, grow), width: v.w, height: grow };
      svg.appendChild(el("rect", { class: `divider${selected ? " selected" : ""}`, x: v.x, y: toY(v.y, v.d), width: v.w, height: v.d }));
      const handle = el("rect", { class: `handle ${v.axis}`, ...hit });
      handle.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        // Capture on the svg: it survives the re-renders a drag causes.
        try {
          svg.setPointerCapture(e.pointerId);
        } catch {
          // Synthetic or already-released pointers can't be captured; dragging still works inside the svg.
        }
        const ctm = svg.getScreenCTM();
        const scale = ctm ? 1 / ctm.a : 1; // mm per screen px
        drag = { divider: v, startMm: along(v, e, scale), scale };
        events.select({ kind: "divider", id: v.id });
        events.dragStart(v);
      });
      svg.appendChild(handle);
    }
  }

  // x grows to the right; y grows up the screen (toward the drawer back).
  const along = (v: DividerBox, e: PointerEvent, scale: number) =>
    v.axis === "x" ? e.clientX * scale : -e.clientY * scale;
  let justDragged = false;
  svg.addEventListener("pointermove", (e) => {
    if (drag) events.drag(drag.divider, along(drag.divider, e, drag.scale) - drag.startMm, false);
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    events.drag(drag.divider, along(drag.divider, e, drag.scale) - drag.startMm, true);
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
  return { render };
}
