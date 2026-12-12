// The export popover: which tiles are on, its title and button text, and the mini plan the tiles are picked on.
import type { Design, GenerateResult } from "../core/index.js";
import { h, s } from "./dom.js";
import { INK, TEAL } from "./modelface.js";
import { planInput, planShapes, type ThumbBox } from "./thumb.js";

export interface ExportChoice {
  /** All tile ids, in order. */
  tiles: string[];
  /** Tiles picked; null = all. */
  picked: Set<string> | null;
  map: boolean;
  json: boolean;
}

const isOn = (picked: Set<string> | null, id: string) => !picked || picked.has(id);
const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

/** Title, file count and button text (counts match `exportFiles`: no map for a one-tile design). */
export function exportSummary(c: ExportChoice) {
  const multi = c.tiles.length > 1;
  const on = c.tiles.filter((id) => isOn(c.picked, id)).length;
  const count = on + (multi && c.map ? 1 : 0) + (c.json ? 1 : 0);
  const title = !multi ? "Export" : on === c.tiles.length ? "Export all tiles" : `Export ${on} of ${c.tiles.length} tiles`;
  return { title, files: count, button: `Export ${files(count)}`, disabled: count === 0 };
}

/** The picked set after clicking tile `id` (on ↔ off). */
export function toggleTile(tiles: string[], picked: Set<string> | null, id: string): Set<string> {
  const next = new Set(tiles.filter((t) => isOn(picked, t)));
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** The text button by "Tiles": "None" when all are on (turns all off), else "All" (turns all on). */
export function allOrNone(tiles: string[], picked: Set<string> | null): { label: "All" | "None"; next: Set<string> | null } {
  return tiles.every((t) => isOn(picked, t)) ? { label: "None", next: new Set() } : { label: "All", next: null };
}

/** The mini plan's box: about 260 px wide, tiles 4 px apart, 2 px walls. */
export const MINI_PLAN: ThumbBox = { w: 260, h: 300, gap: 4, stroke: 2, radius: 2 };

/**
 * The drawer with each tile as its own piece (front at the bottom): size (px, walls
 * included); per tile its wall's centreline box (x, y from the drawing's top-left
 * corner), its compartments' parts in their colours (one colour per compartment,
 * the same on every tile it spans, #100) and its divider lines, both in that box's
 * own coordinates.
 */
export function miniPlan(d: Design, r: GenerateResult, box: ThumbBox = MINI_PLAN) {
  const input = planInput(d, r);
  const { w, h, pad, tiles, cells, bars } = planShapes(input, box);
  return {
    w,
    h,
    tiles: tiles.map((t, i) => ({
      id: input.tiles[i].id,
      x: t.l + pad,
      y: t.t + pad,
      w: t.r - t.l,
      h: t.b - t.t,
      cells: cells.filter((c) => c.tile === i).map((c) => ({ id: c.id, fill: c.fill, x: c.x - t.l, y: c.y - t.t, w: c.w, h: c.h })),
      lines: bars.filter((b) => b.tile === i).map((b) => ({ x1: b.x1 - t.l, y1: b.y1 - t.t, x2: b.x2 - t.l, y2: b.y2 - t.t })),
    })),
  };
}

const OFF = { fill: "#F7F8FA", ink: "#C3C9D0", id: "#8A939E" };

/** The mini plan's DOM: each tile a button (check badge on, grey off) that picks `onPick(next picked set)`. */
export function miniPlanView(m: ReturnType<typeof miniPlan>, picked: Set<string> | null, onPick: (next: Set<string>) => void) {
  const ids = m.tiles.map((t) => t.id);
  const p = MINI_PLAN.stroke / 2;
  return h(
    "div",
    { class: "xp-plan", style: `width:${m.w}px;height:${m.h}px` },
    m.tiles.map((t) => {
      const on = isOn(picked, t.id);
      const ink = on ? INK : OFF.ink;
      const W = t.w + 2 * p;
      const H = t.h + 2 * p;
      return h(
        "button",
        {
          type: "button",
          class: on ? "xp-tile" : "xp-tile off",
          "aria-pressed": String(on),
          "aria-label": t.id,
          style: `left:${t.x - p}px;top:${t.y - p}px;width:${W}px;height:${H}px`,
          onClick: () => onPick(toggleTile(ids, picked, t.id)),
        },
        s(
          "svg",
          { width: W, height: H, viewBox: `${-p} ${-p} ${W} ${H}`, "aria-hidden": "true" },
          s("rect", { x: 0, y: 0, width: Math.max(t.w, 0), height: Math.max(t.h, 0), rx: MINI_PLAN.radius, fill: on ? "#fff" : OFF.fill, stroke: ink, "stroke-width": MINI_PLAN.stroke }),
          // Picked: each compartment in its colour; left out: all grey.
          on ? t.cells.map((c) => s("rect", { x: c.x, y: c.y, width: c.w, height: c.h, fill: c.fill, "data-cell": c.id })) : [],
          t.lines.map((l) => s("line", { ...l, stroke: ink, "stroke-width": 1.5 })),
          // Check badge, 16 px, top-left; id bottom-right.
          on
            ? [
                s("circle", { cx: 14, cy: 14, r: 8, fill: TEAL }),
                s("path", { d: "M10 14l3 3 5-6", fill: "none", stroke: "#fff", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }),
              ]
            : s("circle", { cx: 14, cy: 14, r: 7.5, fill: "#fff", stroke: OFF.ink, "stroke-width": 1.5 }),
          s("text", { x: t.w - 7, y: t.h - 8, "text-anchor": "end", fill: on ? INK : OFF.id }, t.id),
        ),
      );
    }),
  );
}
