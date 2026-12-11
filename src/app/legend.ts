// The plan's legend: which marks the plan draws for the open design, and the
// button by the reset button that lists them in a popover.
import type { Rect } from "../core/index.js";
import { h, icon, s } from "./dom.js";
import { CELL_PALETTE } from "./cellcolors.js";

/** A kind of mark on the plan, in legend order. */
export type MarkKind = "seam" | "forced" | "notch" | "height" | "shrunk";

/** What the plan draws: enough of its input to tell which marks show. */
export interface MarkInput {
  /** Tiles labelled on the plan (none for a single tile that fits). */
  tiles: unknown[];
  forcedSeams: unknown[];
  floorSeams?: unknown[];
  /** `parts`: a wall cut at crossings with settings per part (#188): those, not the divider's, are drawn. */
  dividers: { effectiveNotch?: unknown; height?: number; parts?: { effectiveNotch?: unknown; height?: number }[] }[];
  compartments: (Rect & { id: string })[];
  raw: Map<string, Rect>;
}

/** A compartment smaller than laid out: a seam's walls took some of it (its label is underlined). */
export const isShrunk = (c: Rect, raw: Rect | undefined) => !!raw && (Math.abs(raw.w - c.w) > 1e-6 || Math.abs(raw.d - c.d) > 1e-6);

/** The marks the plan shows, in legend order. */
export function planMarks(input: MarkInput): MarkKind[] {
  const shows: Record<MarkKind, boolean> = {
    seam: input.tiles.length > 1,
    forced: input.forcedSeams.length + (input.floorSeams?.length ?? 0) > 0,
    notch: input.dividers.some((v) => (v.parts ?? [v]).some((q) => !!q.effectiveNotch)),
    height: input.dividers.some((v) => (v.parts ?? [v]).some((q) => q.height !== undefined)),
    shrunk: input.compartments.some((c) => isShrunk(c, input.raw.get(c.id))),
  };
  return (Object.keys(shows) as MarkKind[]).filter((k) => shows[k]);
}

/** Each mark's name in the popover. */
const NAMES: Record<MarkKind, string> = {
  seam: "Tile seam",
  forced: "Floor seam",
  notch: "Finger notch",
  height: "Custom height",
  shrunk: "Shrunk size",
};


/** The seam swatches' two tiles: compartment colours, as the plan has them on either side. */
export const SWATCH_COLORS: Partial<Record<MarkKind, [string, string]>> = {
  seam: [CELL_PALETTE[0].tint, CELL_PALETTE[1].tint],
  forced: [CELL_PALETTE[0].tint, CELL_PALETTE[0].tint],
};

/** A 26 × 16 swatch drawn like the plan; `k` parts take the ink (teal on a hovered row). */
function swatch(kind: MarkKind): Element {
  if (kind === "height") return h("i", { class: "lg-sw lg-h" }, h("span", {}, "H"), h("b", {}, "40"));
  if (kind === "shrunk") return h("i", { class: "lg-sw lg-shrunk" }, "72");
  const svg = s("svg", { class: "lg-sw", width: 26, height: 16, viewBox: "0 0 26 16", "aria-hidden": "true" });
  const rect = (x: number, y: number, w: number, hh: number, fill: string | null) => s("rect", { x, y, width: w, height: hh, ...(fill ? { fill } : { class: "k" }) });
  // Coloured as the plan draws compartments (#100): a tile seam runs along a divider, between two
  // compartments in two colours; a floor seam cuts through one compartment, one colour on both tiles.
  const [a, b] = SWATCH_COLORS[kind] ?? ["#fff", "#fff"];
  const tiles = [rect(0, 0, 11.5, 16, a), rect(14.5, 0, 11.5, 16, b)];
  if (kind === "seam") svg.append(...tiles, rect(8.5, 0, 3, 16, null), rect(14.5, 0, 3, 16, null));
  if (kind === "forced") svg.append(...tiles, rect(9.5, 0, 7, 3, null), rect(9.5, 13, 7, 3, null));
  if (kind === "notch") svg.append(rect(0, 6.5, 7, 3, null), rect(7, 6.5, 12, 3, "#C3C9D0"), rect(19, 6.5, 7, 3, null));
  return svg;
}

/**
 * The legend button (bottom-right of the plan area) and its popover. It lists
 * the marks given to `setMarks`; hovering a row asks for that kind to be
 * highlighted on the plan. No marks: no button.
 */
export function createLegend(host: HTMLElement, highlight: (kind: MarkKind | null) => void) {
  const button = h("button", { type: "button", class: "lv-ctl lv-legend", "aria-label": "Legend", title: "Legend", "aria-pressed": "false", "aria-expanded": "false", hidden: true }, icon("legend", 18, 2.2));
  const pop = h("div", { class: "lv-pop", role: "dialog", "aria-label": "Legend", hidden: true });
  host.append(button, pop);
  let marks: MarkKind[] = [];
  let isOpen = false;

  /** One row per mark: hovering it highlights that kind. */
  const rows = () =>
    marks.map((kind) => {
      const row = h("div", { class: "lg-row", "data-mark": kind }, swatch(kind), h("span", {}, NAMES[kind]));
      row.addEventListener("pointerenter", () => highlight(kind));
      row.addEventListener("pointerleave", () => highlight(null));
      return row;
    });

  function setOpen(open: boolean) {
    if (open === isOpen) return;
    isOpen = open;
    pop.hidden = !open;
    button.setAttribute("aria-pressed", String(open));
    button.setAttribute("aria-expanded", String(open));
    if (open) {
      pop.replaceChildren(...rows());
      document.addEventListener("pointerdown", outside, true);
      document.addEventListener("keydown", esc, true);
    } else {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", esc, true);
      highlight(null);
    }
  }
  const outside = (e: Event) => {
    if (!pop.contains(e.target as Node) && !button.contains(e.target as Node)) setOpen(false);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    setOpen(false);
  };
  button.addEventListener("click", () => setOpen(!isOpen));

  return {
    /** The marks the plan drew; the button and rows follow them. */
    setMarks(next: MarkKind[]) {
      if (next.join() === marks.join()) return;
      marks = next;
      button.hidden = !marks.length;
      if (!marks.length) setOpen(false);
      else if (isOpen) {
        highlight(null);
        pop.replaceChildren(...rows());
      }
    },
  };
}
