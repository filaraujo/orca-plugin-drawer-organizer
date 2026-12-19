import type { Design, GenerateResult } from "../core/index.js";
import { planInput, planShapes, type ThumbBox } from "./thumb.js";

export interface ExportChoice {
  tiles: string[];
  picked: Set<string> | null;
  map: boolean;
  json: boolean;
}

export const isOn = (picked: Set<string> | null, id: string) => !picked || picked.has(id);
const files = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

export function exportSummary(c: ExportChoice) {
  const multi = c.tiles.length > 1;
  const on = c.tiles.filter((id) => isOn(c.picked, id)).length;
  const count = on + (multi && c.map ? 1 : 0) + (c.json ? 1 : 0);
  const title = !multi ? "Export" : on === c.tiles.length ? "Export all tiles" : `Export ${on} of ${c.tiles.length} tiles`;
  return { title, files: count, button: `Export ${files(count)}`, disabled: count === 0 };
}

export function toggleTile(tiles: string[], picked: Set<string> | null, id: string): Set<string> {
  const next = new Set(tiles.filter((t) => isOn(picked, t)));
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function allOrNone(tiles: string[], picked: Set<string> | null): { label: "All" | "None"; next: Set<string> | null } {
  return tiles.every((t) => isOn(picked, t)) ? { label: "None", next: new Set() } : { label: "All", next: null };
}

export const MINI_PLAN: ThumbBox = { w: 260, h: 300, gap: 4, stroke: 2, radius: 2 };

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
