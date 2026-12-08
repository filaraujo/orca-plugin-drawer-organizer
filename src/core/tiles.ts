// Splitting the insert into bed-sized tiles.
//
// Cuts are guillotine cuts across the whole piece being cut. A cut either sits
// on a divider that spans the piece (a "divider" seam), or, when a compartment
// is itself larger than the usable bed, runs through that compartment's floor
// (a "forced" seam). Dividers set to seam "off" are never cut; dividers set to
// "on" are always cut when the layout allows it.
//
// The search picks, in order: the fewest "on" dividers left uncut, the least
// oversized area (pieces no cut can bring onto the bed), the fewest forced
// seams, the fewest tiles, the shortest forced seams, and then the largest
// smallest tile (no slivers). Fewer tiles wins over shorter forced seams, so a
// forced seam may run on through compartments that fit the bed.
// A piece fits if it fits the usable bed either way round.
//
// A divider cut at crossings into parts with settings of their own (#188) has
// a seam mode per part. A cut along it through a piece follows each part
// inside the piece: none may be Joined, and it is manual if one is Split. So
// a part is a cut line of its own only where it runs right across the piece
// being cut. To bring that about, a piece holding a Split part no cut can
// follow yet may also be cut along a wall joined across crossings (dividers
// in line moving as one), which no single divider spans.
import type { Axis, Compartment, DividerBox, SeamMode } from "./layout.js";

/** Piece of the insert, edges on the outer boundary or on seam centrelines. */
interface Piece {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Cut {
  /** The divider carrying the seam; null for a forced floor seam. */
  dividerId: string | null;
  /** Along a wall joined across crossings (#188): every divider of it, in order (`dividerId` the first). */
  dividerIds?: string[];
  axis: Axis;
  /** Seam centreline in insert coordinates, mm. */
  position: number;
  /** Where the seam line starts and ends along the other axis, mm. */
  span: [number, number];
  kind: "divider" | "forced";
  /** The divider's seam was set to "on" by hand. */
  manual: boolean;
  /** For a forced seam: the oversized compartment it runs through. */
  compartmentId?: string;
}

export interface PlannedTile {
  id: string;
  row: number;
  col: number;
  rotated: boolean;
  /** Tile rectangle in insert coordinates (seam gaps already removed). */
  x: number;
  y: number;
  w: number;
  d: number;
  fits: boolean;
}

export interface TilePlan {
  tiles: PlannedTile[];
  cuts: Cut[];
  /** Dividers set to seam "on" that no guillotine cut could follow. */
  unmet: string[];
  /** Parts set to seam "on" that no guillotine cut could follow (#188): divider and the part's segment keys. */
  unmetParts: { dividerId: string; keys: string[] }[];
}

/** The dividers a cut runs along. */
export const cutDividers = (c: Pick<Cut, "dividerId" | "dividerIds">): string[] => c.dividerIds ?? (c.dividerId ? [c.dividerId] : []);

interface Plan {
  pieces: Piece[];
  cuts: Cut[];
  unmet: string[];
  oversize: number;
  forced: number;
  /** Total length of forced seams, mm. */
  forcedLength: number;
}

const EPS = 1e-6;
/** The narrowest tile a forced seam may leave beside a piece edge (the outline or another seam), mm. */
const MIN_STRIP = 10;
// Forced seam lines come from grids of arbitrary length, so they are tidied; a divider
// seam stays exactly on the divider, or its tile edges miss the walls built there.
const clean = (v: number) => Math.round(v * 1e6) / 1e6;

export function planTiles(
  insert: { w: number; d: number },
  /** `joined`: walls joined across crossings, each its dividers in line (two or more). */
  layout: { dividers: DividerBox[]; compartments: Compartment[]; joined?: string[][] },
  bed: { w: number; d: number },
  wall: number,
  gap: number,
): TilePlan {
  // The printed rectangle of a piece: half a gap comes off every seam edge.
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
  /** Along a divider: where it starts and ends. */
  const extent = (v: DividerBox): [number, number] => (v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w]);
  /** Along a divider's axis' other one: a piece's inside, past its walls. */
  const insideOf = (v: DividerBox, p: Piece): [number, number] => (v.axis === "x" ? [p.y0 + wall, p.y1 - wall] : [p.x0 + wall, p.x1 - wall]);
  /**
   * What says a divider's seam mode inside a piece: the divider, or each of its
   * parts (#188) reaching into the piece's inside. `key` names a part's unmet seam.
   */
  const units = (v: DividerBox, p: Piece): { mode: SeamMode; part?: string[] }[] => {
    if (!v.parts) return [{ mode: v.seamMode }];
    const [b0, b1] = insideOf(v, p);
    return v.parts.filter((q) => q.to > b0 + EPS && q.from < b1 - EPS).map((q) => ({ mode: q.seamMode, part: q.keys }));
  };
  const allows = (v: DividerBox, p: Piece) => units(v, p).every((u) => u.mode !== "off");
  const forces = (v: DividerBox, p: Piece) => units(v, p).some((u) => u.mode === "on");
  // A divider can carry a seam through a piece only if it spans the piece's
  // whole inside (its ends meet the walls or seams on both sides). A stepped
  // one (#149) can too, as long as every moved segment inside the piece stands
  // clear of the cut, as a parallel divider must of a forced seam: the seam
  // doubles the wall where it is still on its line, runs through the floor
  // where a segment moved off it, and crosses the jogs like any crossing wall.
  const spans = (v: DividerBox, p: Piece) => {
    const c = centre(v);
    const [b0, b1] = v.axis === "x" ? [p.y0 + wall, p.y1 - wall] : [p.x0 + wall, p.x1 - wall];
    // Off the line by this much, for each segment band of v inside the piece.
    const offs = (v.pieces ?? []).flatMap((r) => {
      const [r0, r1, s0, s1] = v.axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
      return s1 <= b0 + EPS || s0 >= b1 - EPS || r1 - r0 > wall + EPS ? [] : [Math.abs((r0 + r1) / 2 - c)];
    });
    // Some of the wall still stands on the line (a divider moved its whole length has
    // left it: no seam there), and the rest stands clear of it.
    if (v.pieces && (!offs.some((o) => o < EPS) || offs.some((o) => o >= EPS && o < wall + gap - EPS))) return false;
    if (v.axis === "x") {
      return c > p.x0 + EPS && c < p.x1 - EPS && v.y <= p.y0 + wall + EPS && v.y + v.d >= p.y1 - wall - EPS;
    }
    return c > p.y0 + EPS && c < p.y1 - EPS && v.x <= p.x0 + wall + EPS && v.x + v.w >= p.x1 - wall - EPS;
  };
  /**
   * A wall a forced seam on `axis` at `position` would run into, inside piece
   * `p`: the centre of the wall-thick rect it would run along. That's a divider
   * band (or moved segment of it) on `axis`, or a jog of a divider on the other
   * axis: a seam along it would leave a fin. A wall the seam runs across never clashes.
   */
  const clashAt = (axis: Axis, position: number, p: Piece) => {
    const [a0, a1, b0, b1] = axis === "x" ? [p.x0, p.x1, p.y0, p.y1] : [p.y0, p.y1, p.x0, p.x1];
    for (const v of layout.dividers) {
      for (const r of v.pieces ?? [v]) {
        const [r0, r1, s0, s1] = axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
        if (r1 - r0 > wall + EPS) continue;
        const c = (r0 + r1) / 2;
        if (c > a0 + EPS && c < a1 - EPS && s0 < b1 - EPS && s1 > b0 + EPS && Math.abs(c - position) < wall + gap) return c;
      }
    }
    return undefined;
  };
  // A divider lies inside a piece (not on its edge) when its centreline is inside and it overlaps the piece.
  const inside = (v: DividerBox, p: Piece) => {
    const c = centre(v);
    if (v.axis === "x") return c > p.x0 + EPS && c < p.x1 - EPS && v.y < p.y1 - EPS && v.y + v.d > p.y0 + EPS;
    return c > p.y0 + EPS && c < p.y1 - EPS && v.x < p.x1 - EPS && v.x + v.w > p.x0 + EPS;
  };

  /**
   * Forced floor seams for a piece, through each compartment that can't fit
   * the bed (with its walls) within this piece. Lines come from fixed grids,
   * not from the piece, so pieces line their seams up and the search stays
   * small: the fewest equal parts of the whole compartment, and bed-length
   * steps from either end of the insert. Of each grid, only the line nearest
   * each piece edge that still leaves a part that fits is tried. A line that
   * lands on a parallel divider is moved just past it (toward the edge it is
   * measured from, so the part still fits).
   */
  const forcedCuts = (p: Piece): Cut[] => {
    const out: Cut[] = [];
    const seen = new Set<string>();
    for (const c of layout.compartments) {
      // The compartment and its walls, clipped to the piece.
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
        // How long a part may be along this axis, given its width across it.
        const max = cross <= bedShort + EPS ? bedLong : bedShort;
        if (hi - lo <= max + EPS) continue;
        const end = axis === "x" ? insert.w : insert.d;
        const [p0, p1] = axis === "x" ? [p.x0, p.x1] : [p.y0, p.y1];
        const c0 = axis === "x" ? c.x : c.y;
        const c1 = c0 + (axis === "x" ? c.w : c.d);
        // Equal parts of the whole compartment with its walls.
        const w0 = Math.max(0, c0 - wall);
        const w1 = Math.min(end, c1 + wall);
        const n = Math.ceil((w1 - w0) / max - EPS);
        const part = (w1 - w0) / n;
        const kLo = Math.floor((lo - w0) / part + EPS) + 1;
        const kHi = Math.ceil((hi - w0) / part - EPS) - 1;
        // [position, direction to move it off a divider]
        const tries: [number, -1 | 1][] = [
          // Grid from the insert's front/left edge: last line within a bed length of p0.
          [Math.floor((p0 + max) / max + EPS) * max, -1],
          // Grid from the back/right edge: first line within a bed length of p1.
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
          // Through this compartment's floor, inside this piece, clear of dividers.
          if (position <= Math.max(lo, c0) + EPS || position >= Math.min(hi, c1) - EPS) continue;
          // Moved off a wall, it may land beside the piece's edge: no strip tiles. That edge
          // may be another seam (a forced one just across a jog, say): the tiles between
          // lose half a gap at each seam, so it's their printed size that counts.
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

  /**
   * Cuts along walls joined across crossings (#188) that run right across piece
   * `p`: their dividers in line, straight, end to end but for the walls they
   * cross, none Joined inside the piece.
   */
  const byId = new Map(layout.dividers.map((v) => [v.id, v]));
  const lineCuts = (p: Piece): Cut[] =>
    (layout.joined ?? []).flatMap((ids): Cut[] => {
      const vs = ids.map((id) => byId.get(id)).filter((v): v is DividerBox => !!v && !v.pieces);
      if (vs.length !== ids.length || vs.length < 2) return [];
      const v0 = vs[0];
      const c = centre(v0);
      if (vs.some((v) => v.axis !== v0.axis || Math.abs(centre(v) - c) > EPS)) return [];
      const [lo, hi] = v0.axis === "x" ? [p.x0, p.x1] : [p.y0, p.y1];
      if (c <= lo + EPS || c >= hi - EPS) return [];
      const [b0, b1] = insideOf(v0, p);
      const runs = vs.map(extent).filter(([a, b]) => b > b0 + EPS && a < b1 - EPS).sort((x, y) => x[0] - y[0]);
      if (!runs.length || runs[0][0] > b0 + EPS || runs[runs.length - 1][1] < b1 - EPS) return [];
      // End to end, but for a crossed wall's thickness between them.
      if (runs.some((run, k) => k > 0 && run[0] - runs[k - 1][1] > wall + EPS)) return [];
      const on = vs.filter((v) => {
        const [a, b] = extent(v);
        return b > b0 + EPS && a < b1 - EPS;
      });
      if (on.length < 2 || !on.every((v) => allows(v, p))) return [];
      return [
        {
          dividerId: on[0].id,
          dividerIds: on.map((v) => v.id),
          axis: v0.axis,
          position: c,
          span: v0.axis === "x" ? [p.y0, p.y1] : [p.x0, p.x1],
          kind: "divider",
          manual: on.some((v) => forces(v, p)),
        },
      ];
    });

  const minArea = (pl: Plan) => Math.min(...pl.pieces.map((p) => (p.x1 - p.x0) * (p.y1 - p.y0)));
  const better = (a: Plan, b: Plan) => {
    // A divider split by a cross seam can be uncut in two pieces; count it once.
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
    // A part's unmet seam is named `id#key` (its first segment's key).
    const unmet = ordered.flatMap((v) => (inside(v, p) ? units(v, p).filter((u) => u.mode === "on").map((u) => (u.part ? `${v.id}#${u.part[0]}` : v.id)) : []));
    let best: Plan = { pieces: [p], cuts: [], unmet, oversize: fitsAs(r.w, r.d) ? 0 : r.w * r.d, forced: 0, forcedLength: 0 };
    if (best.oversize > 0 || unmet.length) {
      const candidates: Cut[] = ordered
        .filter((v) => allows(v, p) && spans(v, p))
        .map((v) => ({
          dividerId: v.id,
          axis: v.axis,
          position: centre(v),
          span: v.axis === "x" ? [p.y0, p.y1] : [p.x0, p.x1],
          kind: "divider",
          manual: forces(v, p),
        }));
      // A Split part waiting for a piece it runs right across (#188): the walls joined across crossings may make one.
      if (unmet.some((u) => u.includes("#"))) candidates.push(...lineCuts(p));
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
  // Rows run front (y = 0) to back; columns count left to right within a row.
  // Tiles starting within a wall of each other share a row.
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
  // An "on" divider cut in some pieces is shown as a seam; only report those cut nowhere.
  // A part (#188) is met where a cut along its divider runs along it.
  const cutIds = new Set(plan.cuts.flatMap(cutDividers));
  const all = [...new Set(plan.unmet)];
  const unmet = all.filter((id) => !id.includes("#") && !cutIds.has(id)).sort();
  const unmetParts = all
    .filter((id) => id.includes("#"))
    .flatMap((id) => {
      const [dividerId, key] = id.split("#");
      const part = byId.get(dividerId)?.parts?.find((q) => q.keys[0] === key);
      if (!part) return [];
      const met = plan.cuts.some((k) => cutDividers(k).includes(dividerId) && Math.min(k.span[1], part.to) - Math.max(k.span[0], part.from) > EPS);
      return met ? [] : [{ dividerId, keys: part.keys }];
    });
  return { tiles, cuts: plan.cuts, unmet, unmetParts };
}
