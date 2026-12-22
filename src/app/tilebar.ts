import { addDividerAtSeam, fitDividerNotch, insertSize, layoutOf, pieceKeys, setNotch, setSeam, type Design, type GenerateResult, type LayoutNode, type Rect, type Tile, type Warning } from "../core/index.js";
import { joinedGroups, pieceColors, type CellColor } from "./cellcolors.js";
import { sizeTexts } from "./floorshape.js";
import { mm } from "./format.js";
import { compartmentModelColors, problemModelColors, type ModelSpec } from "./itemModel.js";

export interface BarProblem {
  message: string;
  fix?: () => LayoutNode;
  done?: string;
}

export interface Dim {
  text: string;
  big: boolean;
}

interface Base {
  key: string;
  problems: BarProblem[];
  model?: ModelSpec;
}

export interface PieceFacts {
  name: string;
  color: CellColor;
  height: number;
  ids: string[];
}

export type BarItem =
  | (Base & { kind: "piece"; id: string; dims: Dim[] } & PieceFacts)
  | (Base & { kind: "divider"; id: string; dims: Dim[] })
  | (Base & { kind: "setting"; label: string; value: string });

const dim = (v: number | string, big = false): Dim => ({ text: typeof v === "string" ? v : mm(v), big });
const usableBed = (d: Design) => ({ w: d.bed.w - 2 * d.bedMargin, d: d.bed.d - 2 * d.bedMargin });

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
  const off = result.layout.dividers.filter((v) => v.seamMode === "off" && inTile(v));
  if (!off.length) return { message };
  return { message, fix: () => off.reduce((layout, v) => setSeam(layout, v.id, "auto"), design.layout) };
}

function oversizeCompartment(design: Design, c: Rect, w: Extract<Warning, { kind: "oversizeCompartment" }>): BarProblem {
  const start = w.axis === "x" ? c.x : c.y;
  const at = w.forcedSeamPositions.map((p) => mm(p - start)).join(", ");
  return {
    message: `${w.axis === "x" ? "Wider" : "Deeper"} than the bed: floor cut at ${at} mm`,
    fix: () => addDividerAtSeam(design, w.compartmentId, w.axis, w.forcedSeamPosition),
    done: `Divider added at ${mm(w.forcedSeamPosition - start)} mm`,
  };
}

const seamNotPossible = (design: Design, dividerId: string): BarProblem => ({
  message: "Can't carry a seam: it doesn't cross a whole tile",
  fix: () => setSeam(design.layout, dividerId, "auto"),
});

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const humanize = (key: string) => cap(key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\./g, " ").toLowerCase());

function setting(design: Design, problem: string, k: number): BarItem {
  const m = problem.match(/^(?:divider (\S+)|([\w.]+):?)(?: (-?[\d.]+ mm))? (.+)$/);
  const label = m ? (m[1] ?? humanize(m[2])) : "Design";
  return { kind: "setting", key: `setting:${k}`, label, value: m?.[3] ?? "", problems: [{ message: cap(m ? m[4] : problem), ...ownNotch(design, problem) }] };
}

/** A default notch too big for one divider: give that divider a notch of its own that fits (#454). */
function ownNotch(design: Design, problem: string): Pick<BarProblem, "fix" | "done"> {
  const id = /^defaultNotch\.\w+ .* for divider ([^\s:]+)/.exec(problem)?.[1];
  const notch = id && fitDividerNotch(design, id);
  if (!id || !notch) return {};
  const sizes = [notch.width !== undefined && `${mm(notch.width)} mm wide`, notch.depthRatio !== undefined && `${Math.round(notch.depthRatio * 100)} % deep`];
  return { fix: () => setNotch(design.layout, id, notch), done: `${id} notch ${sizes.filter(Boolean).join(", ")}` };
}


const EPS = 0.01;
const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;

export const pieceLetter = (i: number): string => (i < 26 ? "" : pieceLetter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

const idNum = (id: string) => Number(/(\d+)$/.exec(id)?.[1] ?? Infinity);
const bbox = (rs: readonly Rect[]): Rect => {
  const x = Math.min(...rs.map((r) => r.x));
  const y = Math.min(...rs.map((r) => r.y));
  return { x, y, w: Math.max(...rs.map((r) => r.x + r.w)) - x, d: Math.max(...rs.map((r) => r.y + r.d)) - y };
};

const isLetter = (v: unknown): v is string => typeof v === "string" && /^[A-Z]+$/.test(v);
const byLetter = (a: string, b: string) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0);

export function pieceNames(groups: readonly (readonly string[])[], laid: readonly (Rect & { id: string })[], stored?: Design["letters"]): string[] {
  const byId = new Map(laid.map((c) => [c.id, c]));
  const raws = groups.map((ids) => bbox(ids.map((id) => byId.get(id)!)));
  const key = (v: number) => Math.round(v * 10);
  const rows = [...new Set(raws.map((r) => key(r.y)))].sort((a, b) => a - b);
  const order = raws
    .map((r, i) => {
      const cols = [...new Set(raws.filter((o) => key(o.y) === key(r.y)).map((o) => key(o.x)))].sort((a, b) => a - b);
      return { i, row: rows.indexOf(key(r.y)), col: cols.indexOf(key(r.x)) };
    })
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((o) => o.i);
  const given = stored && typeof stored === "object" ? stored : {};
  const names: string[] = [];
  const held = new Set<string>();
  for (const i of order) {
    const own = [...new Set(groups[i].map((id) => (Object.hasOwn(given, id) ? given[id] : undefined)).filter(isLetter))].sort(byLetter);
    const letter = own.find((l) => !held.has(l));
    if (letter) held.add((names[i] = letter));
  }
  let n = 0;
  for (const i of order) {
    if (names[i]) continue;
    while (held.has(pieceLetter(n))) n++;
    held.add((names[i] = pieceLetter(n)));
  }
  return names;
}

export function letterMap(pieces: readonly { ids: readonly string[]; name: string }[]): Record<string, string> {
  const pairs = pieces.flatMap((p) => p.ids.map((id) => [id, p.name] as const));
  return Object.fromEntries(pairs.sort(([a], [b]) => idNum(a) - idNum(b) || a.localeCompare(b)));
}

export function sameLetters(a: Design["letters"], b: Design["letters"]): boolean {
  const ka = Object.keys(a ?? {});
  return ka.length === Object.keys(b ?? {}).length && ka.every((k) => a![k] === b?.[k]);
}

export interface Piece {
  id: string;
  ids: string[];
  name: string;
  raw: Rect;
  rect: Rect;
  floor: Rect[];
  /** The inner size: over its compartments' floors. */
  size: [string, string];
  /** The outer size, as printed: over its four piece walls, so at a seam half the seam gap short of it. */
  outer: [string, string];
}

export function printedPieces(design: Design, result: GenerateResult, laid = layoutOf(design)): Piece[] {
  const raw = laid.compartments.filter((c) => !c.empty);
  const rawById = new Map(raw.map((c) => [c.id, c]));
  const cut = new Map(result.layout.compartments.map((c) => [c.id, c]));
  const groups = joinedGroups(raw, design.wall, result.tiles.map((t) => t.footprint), pieceKeys(design.layout)).map((ids) => {
    const sorted = [...ids].sort((a, b) => idNum(a) - idNum(b) || a.localeCompare(b));
    const floor = sorted.map((id): Rect => cut.get(id) ?? rawById.get(id)!);
    const rect = bbox(floor);
    const printed = result.tiles.map((t) => t.footprint).filter((t) => floor.some((c) => overlaps(c, t)));
    // No tile of its own: its floors and a wall on each side.
    const walled = { x: rect.x - design.wall, y: rect.y - design.wall, w: rect.w + 2 * design.wall, d: rect.d + 2 * design.wall };
    return { ids: sorted, raw: bbox(sorted.map((id) => rawById.get(id)!)), rect, floor, size: sizeTexts(floor), outer: sizeTexts(printed.length ? printed : [walled]) };
  });
  const names = pieceNames(
    groups.map((g) => g.ids),
    raw,
    design.letters,
  );
  return groups
    .map((g, i) => ({ id: g.ids[0], ids: g.ids, name: names[i], raw: g.raw, rect: g.rect, floor: g.floor, size: g.size, outer: g.outer }))
    .sort((a, b) => byLetter(a.name, b.name));
}

export function tileNames(design: Design, result: GenerateResult, pieces = printedPieces(design, result)): Map<string, string> {
  const cells = result.layout.compartments;
  const count = new Map<string, number>();
  return new Map(
    result.tiles.map((t) => {
      const on = cells.find((c) => overlaps(c, t.footprint));
      const letter = (on && pieceOf(pieces, on.id)?.name) ?? "X";
      const n = (count.get(letter) ?? 0) + 1;
      count.set(letter, n);
      return [t.id, `${letter}.${n}`];
    }),
  );
}

export function withTileNames(design: Design, result: GenerateResult, pieces?: Piece[]): GenerateResult {
  const names = tileNames(design, result, pieces);
  const name = (id: string) => names.get(id) ?? id;
  return {
    ...result,
    tiles: result.tiles.map((t) => ({ ...t, id: name(t.id) })),
    warnings: result.warnings.map((w) => (w.kind === "tileTooLarge" ? { ...w, tileId: name(w.tileId) } : w)),
  };
}

export const pieceOf = (pieces: readonly Piece[], id: string) => pieces.find((p) => p.ids.includes(id));

export function planPick(items: readonly BarItem[], id: string): string | null {
  const item = items.find((i) => i.kind === "piece" && i.ids.includes(id));
  return item && item.problems.length > 0 ? item.key : null;
}

const inside = (v: Rect, r: Rect) => {
  const cx = v.x + v.w / 2;
  const cy = v.y + v.d / 2;
  return cx > r.x + EPS && cx < r.x + r.w - EPS && cy > r.y + EPS && cy < r.y + r.d - EPS;
};

export function barItems(design: Design, result: GenerateResult | undefined, problems: string[], known?: { pieces: Piece[]; colors: Map<string, CellColor> }): BarItem[] {
  if (!result) return problems.map((p, k) => setting(design, p, k));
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
      const t = result.tiles.find((x) => x.id === w.tileId);
      if (!t) continue;
      const p = tileTooLarge(design, result, t);
      const on = new Set(cells.filter((c) => overlaps(t.footprint, c)).map((c) => itemOf(c.id)));
      for (const item of on) item?.problems.push(p);
    } else if (w.kind === "seamNotPossible") {
      const v = result.layout.dividers.find((x) => x.id === w.dividerId);
      const key = `divider:${w.dividerId}`;
      if (!v || dividers.has(key)) continue;
      const length = v.axis === "x" ? v.d : v.w;
      dividers.set(key, { kind: "divider", key, id: v.id, dims: [dim(length)], problems: [seamNotPossible(design, v.id)],
        model: { kind: "plate", length, h: v.effectiveHeight, colors: problemModelColors } });
    } else {
      const unhandled: never = w;
      void unhandled;
    }
  }
  const wall = design.wall;
  for (const p of pieces) {
    const item = items.get(p.id)!;
    const bad = item.problems.length > 0;
    const o = { x: p.rect.x - wall, y: p.rect.y - wall };
    const inner = result.layout.dividers
      .filter((v) => inside(v, p.rect))
      .map((v) => ({ x: v.x - o.x, y: v.y - o.y, w: v.w, d: v.d, h: v.effectiveHeight, axis: v.axis }));
    item.model = {
      kind: "tray",
      w: p.rect.w + 2 * wall,
      d: p.rect.d + 2 * wall,
      h,
      colors: bad ? problemModelColors : compartmentModelColors(item.color),
      dividers: inner,
    };
  }
  return [...items.values(), ...dividers.values()];
}
