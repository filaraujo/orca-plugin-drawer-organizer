// The export popover's state read-outs: which tiles are on, its title and the button's text.
import type { Design, GenerateResult } from "../core/index.js";
import { planInput, planShapes, type ThumbBox } from "./thumb.js";

export interface ExportChoice {
  /** All tile ids, in order. */
  tiles: string[];
  /** Tiles picked; null = all. */
  picked: Set<string> | null;
  map: boolean;
  json: boolean;
  /** Files already in the folder the user is asked to replace; null = not asked. */
  replace: string[] | null;
}

const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

/** Title, file count and button text (counts match `exportFiles`: no map for a one-tile design). */
export function exportSummary(c: ExportChoice) {
  const multi = c.tiles.length > 1;
  const on = c.tiles.filter((id) => !c.picked || c.picked.has(id)).length;
  const count = on + (multi && c.map ? 1 : 0) + (c.json ? 1 : 0);
  const title = !multi ? "Export" : on === c.tiles.length ? "Export all tiles" : `Export ${on} of ${c.tiles.length} tiles`;
  const n = c.replace?.length ?? 0;
  return {
    title,
    files: count,
    button: c.replace ? `Replace ${files(n)}` : `Export ${files(count)}`,
    /** The grey line over the button when files would be replaced. */
    existing: c.replace ? `${files(n)} already in this folder` : null,
    disabled: !c.replace && count === 0,
  };
}

const isOn = (picked: Set<string> | null, id: string) => !picked || picked.has(id);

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
export const MINI_PLAN: ThumbBox = { w: 260, h: 300, gap: 4, stroke: 2 };

/**
 * The drawer with each tile as its own piece (front at the bottom): size (px, walls
 * included); per tile its wall's centreline box (x, y from the drawing's top-left
 * corner) and its divider lines in that box's own coordinates.
 */
export function miniPlan(d: Design, r: GenerateResult, box: ThumbBox = MINI_PLAN) {
  const input = planInput(d, r);
  const { w, h, pad, tiles, bars } = planShapes(input, box);
  return {
    w,
    h,
    tiles: tiles.map((t, i) => ({
      id: input.tiles[i].id,
      tint: input.tiles[i].tint,
      x: t.l + pad,
      y: t.t + pad,
      w: t.r - t.l,
      h: t.b - t.t,
      lines: bars.filter((b) => b.tile === i).map((b) => ({ x1: b.x1 - t.l, y1: b.y1 - t.t, x2: b.x2 - t.l, y2: b.y2 - t.t })),
    })),
  };
}
