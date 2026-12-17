import type { Axis, Compartment, DividerBox } from "./layout.js";

interface Piece {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Cut {
  dividerId: string | null;
  axis: Axis;
  position: number;
  span: [number, number];
  kind: "divider" | "forced";
  manual: boolean;
  compartmentId?: string;
}

export interface PlannedTile {
  id: string;
  row: number;
  col: number;
  rotated: boolean;
  x: number;
  y: number;
  w: number;
  d: number;
  fits: boolean;
}

export interface TilePlan {
  tiles: PlannedTile[];
  cuts: Cut[];
  unmet: string[];
}

export const cutDividers = (c: Pick<Cut, "dividerId">): string[] => (c.dividerId ? [c.dividerId] : []);

interface Plan {
  pieces: Piece[];
  cuts: Cut[];
  unmet: string[];
  oversize: number;
  forced: number;
  forcedLength: number;
}

const EPS = 1e-6;
const MIN_STRIP = 10;
const clean = (v: number) => Math.round(v * 1e6) / 1e6;

export function planTiles(
  insert: { w: number; d: number },
  layout: { dividers: DividerBox[]; compartments: Compartment[] },
  bed: { w: number; d: number },
  wall: number,
  gap: number,
): TilePlan {
  const rect = (p: Piece) => {
    const x = p.x0 > EPS ? p.x0 + gap / 2 : p.x0;
    const y = p.y0 > EPS ? p.y0 + gap / 2 : p.y0;
    const x1 = p.x1 < insert.w - EPS ? p.x1 - gap / 2 : p.x1;
    const y1 = p.y1 < insert.d - EPS ? p.y1 - gap / 2 : p.y1;
    return { x, y, w: x1 - x, d: y1 - y };
  };
  const fitsAs = (w: number, d: number) => {
    if (w <= bed.w + EPS && d <= bed.d + EPS) return "flat" as const;
    if (d <= bed.w + EPS && w <= bed.d + EPS) return "rotated" as const;
    return null;
  };
  const bedShort = Math.min(bed.w, bed.d);
  const bedLong = Math.max(bed.w, bed.d);

  const ordered = [...layout.dividers].sort((a, b) =>
    a.axis !== b.axis ? (a.axis < b.axis ? -1 : 1) : a.axis === "x" ? a.x - b.x : a.y - b.y,
  );
  const centre = (v: DividerBox) => (v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2);
  const allows = (v: DividerBox) => v.seamMode !== "off";
  const forces = (v: DividerBox) => v.seamMode === "on";
  const spans = (v: DividerBox, p: Piece) => {
    const c = centre(v);
    if (v.axis === "x") {
      return c > p.x0 + EPS && c < p.x1 - EPS && v.y <= p.y0 + wall + EPS && v.y + v.d >= p.y1 - wall - EPS;
    }
    return c > p.y0 + EPS && c < p.y1 - EPS && v.x <= p.x0 + wall + EPS && v.x + v.w >= p.x1 - wall - EPS;
  };
  const clashAt = (axis: Axis, position: number, p: Piece) => {
    const [a0, a1, b0, b1] = axis === "x" ? [p.x0, p.x1, p.y0, p.y1] : [p.y0, p.y1, p.x0, p.x1];
    for (const r of layout.dividers) {
      const [r0, r1, s0, s1] = axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
      if (r1 - r0 > wall + EPS) continue;
      const c = (r0 + r1) / 2;
      if (c > a0 + EPS && c < a1 - EPS && s0 < b1 - EPS && s1 > b0 + EPS && Math.abs(c - position) < wall + gap) return c;
    }
    return undefined;
  };
  const inside = (v: DividerBox, p: Piece) => {
    const c = centre(v);
    if (v.axis === "x") return c > p.x0 + EPS && c < p.x1 - EPS && v.y < p.y1 - EPS && v.y + v.d > p.y0 + EPS;
    return c > p.y0 + EPS && c < p.y1 - EPS && v.x < p.x1 - EPS && v.x + v.w > p.x0 + EPS;
  };

  const forcedCuts = (p: Piece): Cut[] => {
    const out: Cut[] = [];
    const seen = new Set<string>();
    for (const c of layout.compartments) {
      const q = {
        x0: Math.max(p.x0, c.x - wall),
        y0: Math.max(p.y0, c.y - wall),
        x1: Math.min(p.x1, c.x + c.w + wall),
        y1: Math.min(p.y1, c.y + c.d + wall),
      };
      if (q.x1 - q.x0 <= 2 * wall + EPS || q.y1 - q.y0 <= 2 * wall + EPS) continue;
      const r = rect(q);
      if (fitsAs(r.w, r.d)) continue;
      for (const axis of ["x", "y"] as const) {
        const [lo, hi, cross] = axis === "x" ? [q.x0, q.x1, r.d] : [q.y0, q.y1, r.w];
        const max = cross <= bedShort + EPS ? bedLong : bedShort;
        if (hi - lo <= max + EPS) continue;
        const end = axis === "x" ? insert.w : insert.d;
        const [p0, p1] = axis === "x" ? [p.x0, p.x1] : [p.y0, p.y1];
        const c0 = axis === "x" ? c.x : c.y;
        const c1 = c0 + (axis === "x" ? c.w : c.d);
        const w0 = Math.max(0, c0 - wall);
        const w1 = Math.min(end, c1 + wall);
        const n = Math.ceil((w1 - w0) / max - EPS);
        const part = (w1 - w0) / n;
        const kLo = Math.floor((lo - w0) / part + EPS) + 1;
        const kHi = Math.ceil((hi - w0) / part - EPS) - 1;
        const tries: [number, -1 | 1][] = [
          [Math.floor((p0 + max) / max + EPS) * max, -1],
          [end - Math.floor((end - p1 + max) / max + EPS) * max, 1],
          [w0 + kLo * part, -1],
          [w0 + kLo * part, 1],
          [w0 + kHi * part, -1],
          [w0 + kHi * part, 1],
        ];
        for (const [start, dir] of tries) {
          let position = clean(start);
          for (let guard = 0; guard < 8; guard++) {
            const clash = clashAt(axis, position, p);
            if (clash === undefined) break;
            position = clean(clash + dir * (wall + gap + 0.05));
          }
          if (position <= Math.max(lo, c0) + EPS || position >= Math.min(hi, c1) - EPS) continue;
          const lost = (edge: number) => gap / 2 + (edge > EPS && edge < end - EPS ? gap / 2 : 0);
          if (position - p0 - lost(p0) < MIN_STRIP - EPS || p1 - position - lost(p1) < MIN_STRIP - EPS) continue;
          if (clashAt(axis, position, p) !== undefined || seen.has(axis + position)) continue;
          seen.add(axis + position);
          out.push({
            dividerId: null,
            axis,
            position,
            span: axis === "x" ? [p.y0, p.y1] : [p.x0, p.x1],
            kind: "forced",
            manual: false,
            compartmentId: c.id,
          });
        }
      }
    }
    return out;
  };

  const minArea = (pl: Plan) => Math.min(...pl.pieces.map((p) => (p.x1 - p.x0) * (p.y1 - p.y0)));
  const better = (a: Plan, b: Plan) => {
    const unmetA = new Set(a.unmet).size;
    const unmetB = new Set(b.unmet).size;
    if (unmetA !== unmetB) return unmetA < unmetB;
    if (Math.abs(a.oversize - b.oversize) > 1e-3) return a.oversize < b.oversize;
    if (a.forced !== b.forced) return a.forced < b.forced;
    if (a.pieces.length !== b.pieces.length) return a.pieces.length < b.pieces.length;
    if (Math.abs(a.forcedLength - b.forcedLength) > 1e-3) return a.forcedLength < b.forcedLength;
    return minArea(a) > minArea(b) + 1e-3;
  };

  const memo = new Map<string, Plan>();
  const solve = (p: Piece): Plan => {
    const key = [p.x0, p.y0, p.x1, p.y1].map((v) => v.toFixed(4)).join(",");
    const hit = memo.get(key);
    if (hit) return hit;
    const r = rect(p);
    const unmet = ordered.filter((v) => inside(v, p) && forces(v)).map((v) => v.id);
    let best: Plan = { pieces: [p], cuts: [], unmet, oversize: fitsAs(r.w, r.d) ? 0 : r.w * r.d, forced: 0, forcedLength: 0 };
    if (best.oversize > 0 || unmet.length) {
      const candidates: Cut[] = ordered
        .filter((v) => allows(v) && spans(v, p))
        .map((v) => ({
          dividerId: v.id,
          axis: v.axis,
          position: centre(v),
          span: v.axis === "x" ? [p.y0, p.y1] : [p.x0, p.x1],
          kind: "divider",
          manual: forces(v),
        }));
      if (best.oversize > 0) candidates.push(...forcedCuts(p));
      for (const cut of candidates) {
        const c = cut.position;
        const [a, b] =
          cut.axis === "x"
            ? [solve({ ...p, x1: c }), solve({ ...p, x0: c })]
            : [solve({ ...p, y1: c }), solve({ ...p, y0: c })];
        const candidate: Plan = {
          pieces: [...a.pieces, ...b.pieces],
          cuts: [cut, ...a.cuts, ...b.cuts],
          unmet: [...a.unmet, ...b.unmet],
          oversize: a.oversize + b.oversize,
          forced: (cut.kind === "forced" ? 1 : 0) + a.forced + b.forced,
          forcedLength: (cut.kind === "forced" ? cut.span[1] - cut.span[0] : 0) + a.forcedLength + b.forcedLength,
        };
        if (better(candidate, best)) best = candidate;
      }
    }
    memo.set(key, best);
    return best;
  };

  const plan = solve({ x0: 0, y0: 0, x1: insert.w, y1: insert.d });
  const rects = plan.pieces.map(rect);
  const rowStarts: number[] = [];
  for (const y of [...new Set(rects.map((r) => r.y))].sort((a, b) => a - b)) {
    if (!rowStarts.length || y - rowStarts[rowStarts.length - 1] > wall + gap) rowStarts.push(y);
  }
  const rowOf = (y: number) => rowStarts.filter((s) => s <= y + EPS).length;
  const tiles = rects
    .map((r) => {
      const row = rowOf(r.y);
      const col = rects.filter((o) => rowOf(o.y) === row && o.x < r.x).length + 1;
      const how = fitsAs(r.w, r.d);
      return { id: `r${row}c${col}`, row, col, rotated: how === "rotated", fits: how !== null, ...r };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col);
  const cutIds = new Set(plan.cuts.flatMap(cutDividers));
  const unmet = [...new Set(plan.unmet)].filter((id) => !cutIds.has(id)).sort();
  return { tiles, cuts: plan.cuts, unmet };
}
