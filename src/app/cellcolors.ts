import { layoutOf, pieceKeys, type Design, type GenerateResult, type Rect } from "../core/index.js";

export interface CellColor {
  tint: string;
  solid: string;
}

export const CELL_PALETTE: readonly CellColor[] = [
  { tint: "#C9F7D1", solid: "#8DE29B" },
  { tint: "#F5BCDE", solid: "#DC75B3" },
  { tint: "#C9E0F7", solid: "#8DB8E2" },
  { tint: "#F7E0C9", solid: "#E2B88D" },
  { tint: "#E1BCF5", solid: "#B875DC" },
  { tint: "#F5F0B0", solid: "#D9D25A" },
  { tint: "#C9F7F7", solid: "#8DE2E2" },
  { tint: "#F7CBC9", solid: "#E2918D" },
  { tint: "#BAF3AE", solid: "#71D65C" },
  { tint: "#AEBBF3", solid: "#5C73D6" },
];

const hex = (h: number, s: number, l: number) => {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

export function slotColor(s: number): CellColor {
  if (s < CELL_PALETTE.length) return CELL_PALETTE[s];
  const h = (17 + (s - CELL_PALETTE.length) * 137.508) % 360;
  return { tint: hex(h, 1, 0.78), solid: hex(h, 0.85, 0.55) };
}

const EPS = 0.01;
const SLACK = 0.5;

export function areNeighbours(a: Rect, b: Rect, wall: number): boolean {
  const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y);
  const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
  const gapY = Math.max(b.y - (a.y + a.d), a.y - (b.y + b.d));
  const near = (g: number) => g >= -EPS && g <= wall + SLACK;
  return (overlapY > EPS && near(gapX)) || (overlapX > EPS && near(gapY));
}

const idNumber = (id: string) => {
  const m = /(\d+)$/.exec(id);
  return m ? Number(m[1]) : NaN;
};

const overlaps = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > EPS && Math.min(a.y + a.d, b.y + b.d) - Math.max(a.y, b.y) > EPS;

export type Cell = Rect & { id: string };

export function joinedGroups(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): string[][] {
  const parent = new Map(cells.map((c) => [c.id, c.id]));
  const find = (id: string): string => {
    const p = parent.get(id)!;
    if (p === id) return id;
    const r = find(p);
    parent.set(id, r);
    return r;
  };
  if (tiles?.length) {
    const joined = (p: Rect, q: Rect) => areNeighbours(p, q, wall) && tiles.some((t) => overlaps(p, t) && overlaps(q, t));
    cells.forEach((a, i) =>
      cells.forEach((b, j) => {
        if (j <= i || !joined(a, b)) return;
        parent.set(find(a.id), find(b.id));
      }),
    );
  }
  if (together?.size) {
    cells.forEach((a, i) => {
      const key = together.get(a.id);
      if (key === undefined) return;
      cells.forEach((b, j) => {
        if (j > i && together.get(b.id) === key && areNeighbours(a, b, wall)) parent.set(find(a.id), find(b.id));
      });
    });
  }
  const groups = new Map<string, string[]>();
  for (const c of cells) {
    const r = find(c.id);
    groups.set(r, [...(groups.get(r) ?? []), c.id]);
  }
  return [...groups.values()];
}

export function compartmentColors(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): Map<string, CellColor> {
  const n = CELL_PALETTE.length;
  const byId = new Map(cells.map((c, i) => [c.id, { c, i, num: idNumber(c.id) }]));
  const rank = (num: number) => (Number.isFinite(num) ? num : Infinity);
  const groups = joinedGroups(cells, wall, tiles, together).map((ids) => {
    const members = ids.map((id) => byId.get(id)!).sort((a, b) => rank(a.num) - rank(b.num) || a.i - b.i);
    return { members, first: members[0] };
  });
  groups.sort((a, b) => rank(a.first.num) - rank(b.first.num) || a.first.i - b.first.i);
  const slot = new Map<(typeof groups)[number], number>();
  const touches = (g: (typeof groups)[number], o: (typeof groups)[number]) =>
    g.members.some(({ c }) => o.members.some(({ c: d }) => areNeighbours(c, d, wall)));
  for (const g of groups) {
    const taken = new Set(groups.filter((o) => o !== g && slot.has(o) && touches(g, o)).map((o) => slot.get(o)!));
    const { num, i } = g.first;
    const start = (((Number.isFinite(num) ? num - 1 : i) % n) + n) % n;
    let pick = -1;
    for (let k = 0; k < n && pick < 0; k++) if (!taken.has((start + k) % n)) pick = (start + k) % n;
    for (let s = n; pick < 0; s++) if (!taken.has(s)) pick = s;
    slot.set(g, pick);
  }
  return new Map(groups.flatMap((g) => g.members.map(({ c }) => [c.id, slotColor(slot.get(g)!)] as const)));
}

export function cellAt<T extends Rect>(cells: readonly T[], x: number, y: number): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const c of cells) {
    const dist = Math.hypot(Math.max(c.x - x, 0, x - (c.x + c.w)), Math.max(c.y - y, 0, y - (c.y + c.d)));
    if (dist < bestD) {
      best = c;
      bestD = dist;
    }
  }
  return best;
}

export type ColoredCell = Cell & { color: CellColor };

export function coloredCells(cells: readonly Cell[], wall: number, tiles?: readonly Rect[], together?: ReadonlyMap<string, string>): ColoredCell[] {
  const colors = compartmentColors(cells, wall, tiles, together);
  return cells.map((c) => ({ id: c.id, x: c.x, y: c.y, w: c.w, d: c.d, color: colors.get(c.id)! }));
}

export function pieceColoredCells(d: Design, r: GenerateResult, laid = layoutOf(d)): ColoredCell[] {
  return coloredCells(
    laid.compartments.filter((c) => !c.empty),
    d.wall,
    r.tiles.map((t) => t.footprint),
    pieceKeys(d.layout),
  );
}

export function pieceColors(d: Design, r: GenerateResult): Map<string, CellColor> {
  return new Map(pieceColoredCells(d, r).map((c) => [c.id, c.color]));
}
