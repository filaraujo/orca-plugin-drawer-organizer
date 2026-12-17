import { segmentKey, type Axis, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import type { PlanInput, Selection } from "./plan.js";

export const HIT_MM = 9;

const EPS = 1e-6;

export type HitInput = Pick<PlanInput, "dividers" | "segments" | "wall" | "tileGap" | "pieceWalls" | "seamTaps">;

export type Hit =
  | { kind: "pieceWall"; index: number; seam: Selection }
  | { kind: "seam"; id: string; select: Selection }
  | { kind: "divider"; id: string }
  | null;

export const dividerLine = (v: Rect & { axis: Axis }) => (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2);

export const dividerEnds = (v: Rect & { axis: Axis }): [number, number] => (v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w]);

export const across = (c: Rect, vertical: boolean): [number, number] => (vertical ? [c.y, c.y + c.d] : [c.x, c.x + c.w]);


export function stretchSpan(segments: readonly WallSegment[], id: string, keys: readonly string[]): [number, number] | undefined {
  const xs = segments.filter((x) => x.dividerId === id && keys.includes(segmentKey(x.cells)));
  if (!xs.length) return undefined;
  return [Math.min(...xs.map((x) => x.from)), Math.max(...xs.map((x) => x.to))];
}

export function seamTapAt(input: Pick<HitInput, "segments" | "seamTaps">, v: GeneratedDivider, along: number): Selection {
  const taps = input.seamTaps?.get(v.id);
  if (!taps) return null;
  const stretch = taps.find((t) => {
    const span = t.stretch && stretchSpan(input.segments, v.id, t.stretch);
    return !!span && along >= span[0] && along <= span[1];
  });
  if (stretch) return { kind: "divider", id: v.id, stretch: stretch.stretch };
  const [a, b] = dividerEnds(v);
  return taps.some((t) => !t.stretch) && along >= a && along <= b ? { kind: "divider", id: v.id } : null;
}

function seamUnder(input: HitInput, axis: Axis, line: number, along: number): Selection {
  if (!input.seamTaps?.size) return null;
  for (const v of input.dividers) {
    if (!v.seam || v.axis !== axis || Math.abs(dividerLine(v) - line) > input.wall + input.tileGap) continue;
    const sel = seamTapAt(input, v, along);
    if (sel) return sel;
  }
  return null;
}

function offLine(p: { x: number; y: number }, vertical: boolean, at: number, a: number, b: number): number {
  const along = vertical ? p.y : p.x;
  if (along < a - EPS || along > b + EPS) return Infinity;
  return Math.abs((vertical ? p.x : p.y) - at);
}

export function hitAt(input: HitInput, p: { x: number; y: number }, reach = HIT_MM / 2): Hit {
  let grip: { index: number; off: number } | null = null;
  (input.pieceWalls ?? []).forEach((pw, index) => {
    const off = offLine(p, pw.axis === "x", pw.line, pw.a, pw.b);
    if (off <= reach + EPS && (!grip || off < grip.off)) grip = { index, off };
  });
  if (grip) {
    const { index } = grip;
    const pw = input.pieceWalls![index];
    return { kind: "pieceWall", index, seam: seamUnder(input, pw.axis, pw.line, pw.axis === "x" ? p.y : p.x) };
  }
  for (const v of [...input.dividers].reverse()) {
    const vertical = v.axis === "x";
    const c = dividerLine(v);
    if (offLine(p, vertical, c, ...dividerEnds(v)) > reach + EPS) continue;
    if (v.seam) return { kind: "seam", id: v.id, select: seamTapAt(input, v, vertical ? p.y : p.x) };
    return { kind: "divider", id: v.id };
  }
  return null;
}
