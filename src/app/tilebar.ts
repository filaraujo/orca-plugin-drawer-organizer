// The bottom strip's items: one card per printed piece (#125), compartments joined
// by a shared wall on one tile together (the grouping colours use, #123), lettered
// A, B, C… by grid position (#122), never one per tile (#117) or per
// compartment; then one per divider with a
// problem; an invalid design gets one per problem. Each problem carries its short
// message (all the strip's wording lives here) and, when there is one, its fix as
// the layout it leads to. Core warnings carry no text of their own (#131).
import { addDividerAtSeam, insertSize, layoutOf, mergedCells, pieceKeys, setPartSettings, setSeam, type Design, type GenerateResult, type LayoutNode, type Rect, type Tile, type Warning } from "../core/index.js";
import { joinedGroups, pieceColors, type CellColor } from "./cellcolors.js";
import { fillGaps, floorRects, notchAxes, pieceGap, sizeTexts, wallPieces, type WallPiece } from "./floorshape.js";
import { mm } from "./format.js";
import { compartmentModelColors, problemModelColors, type ModelSpec } from "./itemModel.js";

export interface BarProblem {
  message: string;
  /** The layout after the fix. */
  fix?: () => LayoutNode;
  /** What the fix did, for its toast: "Divider added at 197.4 mm". */
  done?: string;
}

/** A size in mm; `big` = the number that's too large for the bed. */
export interface Dim {
  text: string;
  big: boolean;
}

interface Base {
  /** Unique among the items. */
  key: string;
  problems: BarProblem[];
  /** Its little 3D model; none for a setting. */
  model?: ModelSpec;
}

/** A printed piece's card: its read-only facts for the popover. */
export interface PieceFacts {
  /** Its letter, by grid position among the pieces: A, B… */
  name: string;
  color: CellColor;
  /** The tray height, mm. */
  height: number;
  /** Its compartments' ids, lowest first; `id` is the first. */
  ids: string[];
}

export type BarItem =
  | (Base & { kind: "piece"; id: string; dims: Dim[] } & PieceFacts)
  | (Base & { kind: "divider"; id: string; dims: Dim[] })
  | (Base & { kind: "setting"; label: string; value: string });

const dim = (v: number | string, big = false): Dim => ({ text: typeof v === "string" ? v : mm(v), big });
const usableBed = (d: Design) => ({ w: d.bed.w - 2 * d.bedMargin, d: d.bed.d - 2 * d.bedMargin });

/** A tile no seam brings onto the bed; fixed by restoring the auto seam on its seam-off dividers. */
function tileTooLarge(design: Design, result: GenerateResult, t: Tile): BarProblem {
  const bed = usableBed(design);
  const f = t.footprint;
  const message =
    f.w > bed.w
      ? `Wider than the bed: ${mm(f.w)} > ${mm(bed.w)} mm`
      : f.d > bed.d
        ? `Deeper than the bed: ${mm(f.d)} > ${mm(bed.d)} mm`
        : `Larger than the bed: ${mm(f.w)} × ${mm(f.d)} > ${mm(bed.w)} × ${mm(bed.d)} mm`;
  const inTile = (v: Rect) => {
    const cx = v.x + v.w / 2;
    const cy = v.y + v.d / 2;
    return cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.d;
  };
  const off = result.layout.dividers.filter((v) => !v.parts && v.seamMode === "off" && inTile(v));
  // Parts of walls cut at crossings set to Joined (#188), each on its own.
  const offParts = result.layout.dividers.flatMap((v) =>
    (v.parts ?? []).filter((q) => q.seamMode === "off" && inTile(v.axis === "x" ? { ...v, y: q.from, d: q.to - q.from } : { ...v, x: q.from, w: q.to - q.from })).map((q) => ({ id: v.id, keys: q.keys })),
  );
  if (!off.length && !offParts.length) return { message };
  return {
    message,
    fix: () =>
      offParts.reduce(
        (layout, q) => setPartSettings(layout, q.id, q.keys, { seam: "auto" }),
        off.reduce((layout, v) => setSeam(layout, v.id, "auto"), design.layout),
      ),
  };
}

/** A compartment larger than the bed: its floor is cut; fixed by a divider at the (first) cut. */
function oversizeCompartment(design: Design, c: Rect, w: Extract<Warning, { kind: "oversizeCompartment" }>): BarProblem {
  const start = w.axis === "x" ? c.x : c.y;
  const at = w.forcedSeamPositions.map((p) => mm(p - start)).join(", ");
  return {
    message: `${w.axis === "x" ? "Wider" : "Deeper"} than the bed: floor cut at ${at} mm`,
    fix: () => addDividerAtSeam(design, w.compartmentId, w.axis, w.forcedSeamPosition),
    done: `Divider added at ${mm(w.forcedSeamPosition - start)} mm`,
  };
}

/** A divider (or a part of one cut at crossings, #188) set to seam on that doesn't cross a whole tile; fixed by its auto seam. */
const seamNotPossible = (design: Design, dividerId: string, part?: string[]): BarProblem =>
  part
    ? {
        message: "Can't carry a seam: this part doesn't run right across a piece",
        fix: () => setPartSettings(design.layout, dividerId, part, { seam: "auto" }),
      }
    : {
        message: "Can't carry a seam: it doesn't cross a whole tile",
        fix: () => setSeam(design.layout, dividerId, "auto"),
      };

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** "cornerRadius" or "topEdge.size" as a label: "Corner radius", "Top edge size". */
const humanize = (key: string) => cap(key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\./g, " ").toLowerCase());

/** A design problem as an item: the setting (or divider) and value it starts with, then the rest. */
function setting(problem: string, k: number): BarItem {
  const m = problem.match(/^(?:divider (\S+)|([\w.]+):?)(?: (-?[\d.]+ mm))? (.+)$/);
  const label = m ? (m[1] ?? humanize(m[2])) : "Design";
  return { kind: "setting", key: `setting:${k}`, label, value: m?.[3] ?? "", problems: [{ message: cap(m ? m[4] : problem) }] };
}


const EPS = 0.01;
const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;

/**
 * A wall's pieces with their heights: on a wall cut at crossings with settings
 * per part (#188), each piece along it is split where its parts meet, each
 * stretch at its part's height (the one between two parts at the taller's).
 */
function partPieces(v: GenerateResult["layout"]["dividers"][number]): (WallPiece & { h: number })[] {
  const parts = v.parts;
  if (!parts) return wallPieces(v).map((p) => ({ ...p, h: v.effectiveHeight }));
  const vertical = v.axis === "x";
  const along = (r: Rect): [number, number] => (vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w]);
  const bounds = parts.map((q, k): [number, number] => {
    const prev = parts[k - 1];
    const next = parts[k + 1];
    const lo = !prev ? -Infinity : prev.effectiveHeight >= q.effectiveHeight ? q.from : prev.to;
    const hi = !next ? Infinity : next.effectiveHeight > q.effectiveHeight ? q.to : next.from;
    return [lo, hi];
  });
  return wallPieces(v).flatMap(({ axis, rect }) => {
    const [b0, b1] = along(rect);
    if (axis !== v.axis) {
      const mid = (b0 + b1) / 2;
      const k = bounds.findIndex(([lo, hi]) => mid >= lo && mid <= hi);
      return [{ axis, rect, h: parts[Math.max(k, 0)].effectiveHeight }];
    }
    return parts.flatMap((q, k) => {
      const [lo, hi] = [Math.max(b0, bounds[k][0]), Math.min(b1, bounds[k][1])];
      if (hi - lo <= 1e-6) return [];
      return [{ axis, rect: vertical ? { ...rect, y: lo, d: hi - lo } : { ...rect, x: lo, w: hi - lo }, h: q.effectiveHeight }];
    });
  });
}

/** A piece's letter by its index: A…Z, then AA, AB… */
export const pieceLetter = (i: number): string => (i < 26 ? "" : pieceLetter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

const idNum = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? Infinity);
const bbox = (rs: readonly Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
};

/** A printed piece: its compartments (lowest id first), its name and its extent. */
export interface Piece {
  /** Its lowest compartment id. */
  id: string;
  ids: string[];
  /** Its letter, by grid position among the pieces: A, B… */
  name: string;
  /** Its compartments' extent as laid out (before seams). */
  raw: Rect;
  /** Its compartments' extent after seams. */
  rect: Rect;
  /** Its floor after seams: every compartment's rectangle, or a notched one's parts (#152). */
  floor: Rect[];
  /** Its width and depth as the strip shows them: a range along an axis a moved segment notches ("110–150", #152). */
  size: [string, string];
  /**
   * A piece with a notched compartment (#152): its region, the floor with the walls
   * between its compartments filled, as disjoint rectangles after seams. Absent for
   * a piece of rectangles, whose region is `rect`.
   */
  region?: Rect[];
}

/**
 * The design's printed pieces (#125): compartments joined by a shared wall on one
 * tile, as `joinedGroups` (#123) finds them. Ordered by position among the pieces,
 * row = rank of its front edge among the pieces' (front first), then column = rank of
 * its left edge among the pieces in that row, and lettered A, B, C… in that order (#122).
 */
export function printedPieces(design: Design, result: GenerateResult, laid = layoutOf(design)): Piece[] {
  // Gaps (#202) are no piece: nothing is printed there.
  const raw = laid.compartments.filter((c) => !c.empty);
  const rawById = new Map(raw.map((c) => [c.id, c]));
  const cut = new Map(result.layout.compartments.map((c) => [c.id, c]));
  const merged = new Set(mergedCells(design.layout).keys());
  const groups = joinedGroups(raw, design.wall, result.tiles.map((t) => t.footprint), pieceKeys(design.layout)).map((ids) => {
    const sorted = [...ids].sort((a, b) => idNum(a) - idNum(b) || a.localeCompare(b));
    const floor = sorted.flatMap((id) => floorRects(cut.get(id) ?? rawById.get(id)!));
    const notched = new Set(sorted.flatMap((id) => [...notchAxes(laid.segments, id, merged)]));
    // Across several compartments, the bands of the walls between them (doubled at a seam) are no line of the piece's own.
    const gap = pieceGap(design.wall, design.tileGap);
    const size = sizeTexts(floor, notched, gap);
    const region = notched.size ? fillGaps(floor, gap) : undefined;
    return { ids: sorted, raw: bbox(sorted.map((id) => rawById.get(id)!)), rect: bbox(floor), floor, size, region };
  });
  const key = (v: number) => Math.round(v * 10);
  const rows = [...new Set(groups.map((g) => key(g.raw.y)))].sort((a, b) => a - b);
  return groups
    .map((g) => {
      const row = groups.filter((o) => key(o.raw.y) === key(g.raw.y));
      const cols = [...new Set(row.map((o) => key(o.raw.x)))].sort((a, b) => a - b);
      return { g, row: rows.indexOf(key(g.raw.y)), col: cols.indexOf(key(g.raw.x)) };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map(({ g }, i) => ({ id: g.ids[0], ids: g.ids, name: pieceLetter(i), raw: g.raw, rect: g.rect, floor: g.floor, size: g.size, ...(g.region ? { region: g.region } : {}) }));
}

/**
 * Each tile's name (by its grid id): the letter of the printed piece on it and its
 * number among that piece's tiles, in tile order: A.1, A.2, B.1… (#122). A tile holds
 * one piece; a piece spans several tiles across floor seams, and across the seams a merge
 * kept (#226). A tile on no compartment (none expected) is X.1, X.2…, still a safe file name.
 */
export function tileNames(design: Design, result: GenerateResult, pieces = printedPieces(design, result)): Map<string, string> {
  const cells = result.layout.compartments;
  const count = new Map<string, number>();
  return new Map(
    result.tiles.map((t) => {
      const on = cells.find((c) => floorRects(c).some((r) => overlaps(r, t.footprint)));
      const letter = (on && pieceOf(pieces, on.id)?.name) ?? "X";
      const n = (count.get(letter) ?? 0) + 1;
      count.set(letter, n);
      return [t.id, `${letter}.${n}`];
    }),
  );
}

/** The result with its tiles (and the warnings naming them) under their names (`tileNames`); `pieces`: its printed pieces, when the caller has them. */
export function withTileNames(design: Design, result: GenerateResult, pieces?: Piece[]): GenerateResult {
  const names = tileNames(design, result, pieces);
  const name = (id: string) => names.get(id) ?? id;
  return {
    ...result,
    tiles: result.tiles.map((t) => ({ ...t, id: name(t.id) })),
    warnings: result.warnings.map((w) => (w.kind === "tileTooLarge" ? { ...w, tileId: name(w.tileId) } : w)),
  };
}

/** The piece holding a compartment. */
export const pieceOf = (pieces: readonly Piece[], id: string) => pieces.find((p) => p.ids.includes(id));

/**
 * The strip item a click on a compartment in the plan opens (#218): its piece's card when that
 * piece has a problem; a valid piece opens nothing.
 */
export function planPick(items: readonly BarItem[], id: string): string | null {
  const item = items.find((i) => i.kind === "piece" && i.ids.includes(id));
  return item && item.problems.length > 0 ? item.key : null;
}

/** Whether a divider runs inside a rect (not along its edge). */
const inside = (v: Rect, r: Rect) => {
  const cx = v.x + v.w / 2;
  const cy = v.y + v.d / 2;
  return cx > r.x + EPS && cx < r.x + r.w - EPS && cy > r.y + EPS && cy < r.y + r.d - EPS;
};

/** The strip's items. `known`: the result's printed pieces and colours, when the caller has them (plansession.ts). */
export function barItems(design: Design, result: GenerateResult | undefined, problems: string[], known?: { pieces: Piece[]; colors: Map<string, CellColor> }): BarItem[] {
  if (!result) return problems.map(setting);
  const h = insertSize(design).h;
  const colors = known?.colors ?? pieceColors(design, result);
  const cells = result.layout.compartments;
  const pieces = known?.pieces ?? printedPieces(design, result);
  const items = new Map<string, Extract<BarItem, { kind: "piece" }>>(
    pieces.map((p) => [
      p.id,
      {
        kind: "piece",
        key: `piece:${p.id}`,
        id: p.id,
        ids: p.ids,
        name: p.name,
        color: colors.get(p.id)!,
        height: h,
        dims: [dim(p.size[0]), dim(p.size[1])],
        problems: [],
      },
    ]),
  );
  const itemOf = (cellId: string) => items.get(pieceOf(pieces, cellId)?.id ?? "");
  const dividers = new Map<string, BarItem>();
  for (const w of result.warnings) {
    if (w.kind === "oversizeCompartment") {
      const c = cells.find((x) => x.id === w.compartmentId);
      const item = c && itemOf(c.id);
      if (item) item.problems.push(oversizeCompartment(design, c, w));
    } else if (w.kind === "tileTooLarge") {
      // No tile cards: each piece on the tile carries it, once.
      const t = result.tiles.find((x) => x.id === w.tileId);
      if (!t) continue;
      const p = tileTooLarge(design, result, t);
      const on = new Set(cells.filter((c) => floorRects(c).some((r) => overlaps(t.footprint, r))).map((c) => itemOf(c.id)));
      for (const item of on) item?.problems.push(p);
    } else if (w.kind === "seamNotPossible") {
      const v = result.layout.dividers.find((x) => x.id === w.dividerId);
      // One card per divider, or per part of one cut at crossings (#188): each with its own Fix.
      const key = w.part ? `divider:${w.dividerId}:${w.part[0]}` : `divider:${w.dividerId}`;
      if (!v || dividers.has(key)) continue;
      const part = w.part && v.parts?.find((q) => q.keys[0] === w.part![0]);
      const length = part ? part.to - part.from : v.axis === "x" ? v.d : v.w;
      dividers.set(key, { kind: "divider", key, id: v.id, dims: [dim(length)], problems: [seamNotPossible(design, v.id, w.part)],
        model: { kind: "plate", length, h: (part ?? v).effectiveHeight, colors: problemModelColors } });
    } else {
      const unhandled: never = w; // a new warning kind needs an item here
      void unhandled;
    }
  }
  const wall = design.wall;
  for (const p of pieces) {
    const item = items.get(p.id)!;
    const bad = item.problems.length > 0;
    // The piece with its outer walls, its inner walls in piece-local mm.
    const o = { x: p.rect.x - wall, y: p.rect.y - wall };
    // A stepped wall (#149) piece by piece. A notched piece (#152): the walls in its region only, never another piece's.
    const region = p.region;
    const mine = (r: Rect) => (region ? region.some((q) => overlaps(q, r)) : inside(r, p.rect));
    const inner = result.layout.dividers.flatMap((v) =>
      partPieces(v)
        .filter(({ rect }) => mine(rect))
        .map(({ rect: r, axis, h }) => ({ x: r.x - o.x, y: r.y - o.y, w: r.w, d: r.d, h, axis })),
    );
    item.model = {
      kind: "tray",
      w: p.rect.w + 2 * wall,
      d: p.rect.d + 2 * wall,
      h,
      colors: bad ? problemModelColors : compartmentModelColors(item.color),
      dividers: inner,
      // Its outline with the outer walls round it, when it isn't the box.
      ...(region ? { outline: region.map((r) => ({ x: r.x - wall - o.x, y: r.y - wall - o.y, w: r.w + 2 * wall, d: r.d + 2 * wall })) } : {}),
    };
  }
  return [...items.values(), ...dividers.values()];
}
