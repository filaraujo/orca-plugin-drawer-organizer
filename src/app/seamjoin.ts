import { innerRegion, isFreeWall, joinFreeWall, joinSeam, layoutOf, mergePieces, planPieces, planTileSeams, tileSeamDividers, type ComputedLayout, type Design, type GenerateResult, type GeneratedDivider, type LayoutNode, type TileSeam } from "../core/index.js";
import type { SeamTapTarget } from "./plan.js";
import { printedPieces } from "./tilebar.js";

export function seamJoin(d: Design, v: Pick<GeneratedDivider, "id">, laid = layoutOf(d)): { next: LayoutNode | null; byGap: boolean } {
  const byGap = laid.segments.some((x) => x.dividerId === v.id && x.cells.some((c) => laid.compartments.some((q) => q.id === c && q.empty)));
  const join = isFreeWall(d.layout, v.id) ? joinFreeWall : joinSeam;
  return { next: byGap ? null : join(d.layout, innerRegion(d), d.wall, v.id), byGap };
}

export function seamJoinPieces(
  d: Design,
  r: GenerateResult,
  v: GeneratedDivider,
  laid = layoutOf(d),
  pieces?: readonly (readonly string[])[],
): { next: LayoutNode | null; byGap: boolean; apart?: true } {
  const { next, byGap } = seamJoin(d, v, laid);
  if (!next) return { next, byGap };
  pieces ??= piecesOf(d, r);
  const cells = laid.segments.filter((x) => x.dividerId === v.id).flatMap((x) => x.cells);
  const ids = pieces.filter((p) => p.some((c) => cells.includes(c))).flat();
  const after = { ...d, layout: next };
  const one = planPieces(layoutOf(after), tileSeamDividers(after)).some((p) => ids.every((c) => p.ids.includes(c)));
  if (one) return { next, byGap };
  const merged = seamMerge(d, r, v, pieces);
  return merged ? { next: merged, byGap } : { next: null, byGap, apart: true };
}

export const seamMerge = (d: Design, r: GenerateResult, v: GeneratedDivider, pieces: readonly (readonly string[])[] = piecesOf(d, r), stretch?: readonly string[]): LayoutNode | null =>
  mergePieces(d.layout, innerRegion(d), d.wall, v.id, pieces, (layout) => tilePlanSeams(d, layout), stretch);

const piecesOf = (d: Design, r: GenerateResult) => printedPieces(d, r).map((p) => p.ids);

const tilePlanMemo = new WeakMap<LayoutNode, Map<string, TileSeam[]>>();
function tilePlanSeams(d: Design, layout: LayoutNode): TileSeam[] {
  const { layout: _, ...settings } = d;
  const key = JSON.stringify(settings);
  let m = tilePlanMemo.get(layout);
  if (!m) tilePlanMemo.set(layout, (m = new Map()));
  if (!m.has(key)) m.set(key, planTileSeams({ ...d, layout }));
  return m.get(key)!;
}

export interface SeamTap {
  v: GeneratedDivider;
  cells: readonly [string, string];
  stretch?: string[];
}

function stretches(laid: ComputedLayout, v: GeneratedDivider, pieces: readonly (readonly string[])[]): { cells: readonly [string, string]; keys: string[] }[] {
  const segs = laid.segments.filter((x) => x.dividerId === v.id).sort((a, b) => a.from - b.from);
  const pair = (cells: readonly [string, string]) => cells.map((c) => pieces.findIndex((p) => p.includes(c))).join();
  if (new Set(segs.map((x) => pair(x.cells))).size < 2) return [];
  const out: { cells: readonly [string, string]; keys: string[]; pair: string }[] = [];
  for (const x of segs) {
    const key = `${x.cells[0]}|${x.cells[1]}`;
    const last = out[out.length - 1];
    if (last?.pair === pair(x.cells)) last.keys.push(key);
    else out.push({ cells: x.cells, keys: [key], pair: pair(x.cells) });
  }
  return out.map(({ cells, keys }) => ({ cells, keys }));
}

export function tappableSeams(d: Design, r: GenerateResult, laid = layoutOf(d), pieces: readonly (readonly string[])[] = piecesOf(d, r)): SeamTap[] {
  const dividers = r.layout.dividers;
  const out: SeamTap[] = [];
  for (const v of dividers) {
    if (!v.seam) continue;
    const seg = laid.segments.find((x) => x.dividerId === v.id);
    if (!seg) continue;
    if (seamMerge(d, r, v, pieces) || seamJoinPieces(d, r, v, laid, pieces).next) out.push({ v, cells: [seg.cells[0], seg.cells[1]] });
    else for (const { cells, keys } of stretches(laid, v, pieces)) if (seamMerge(d, r, v, pieces, keys)) out.push({ v, cells, stretch: keys });
  }
  return out;
}

export function seamTapTargets(taps: readonly SeamTap[], name: (id: string) => string): Map<string, SeamTapTarget[]> {
  const out = new Map<string, SeamTapTarget[]>();
  for (const { v, cells, stretch } of taps) {
    const label = `Select seam ${name(cells[0])} | ${name(cells[1])}`;
    out.set(v.id, [...(out.get(v.id) ?? []), stretch ? { label, stretch } : { label }]);
  }
  return out;
}
