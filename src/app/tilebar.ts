// The bottom strip's items (#117): one card per compartment, named by its grid
// position (r1c1, r1c2…), never one per tile; then one per divider with a
// problem; an invalid design gets one per problem. Each problem carries its short
// message (all the strip's wording lives here) and, when there is one, its fix as
// the layout it leads to. The core's long `message` strings stay for export.
import { addDividerAtSeam, insertSize, layoutOf, setSeam, type Design, type GenerateResult, type LayoutNode, type Rect, type Tile, type Warning } from "../core/index.js";
import { compartmentColors, type CellColor } from "./cellcolors.js";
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

/** A compartment's card: its read-only facts for the popover. */
export interface CompartmentFacts {
  /** Grid position: r1c1, r1c2… */
  name: string;
  color: CellColor;
  /** The tray height, mm. */
  height: number;
  /** The tiles it prints on. */
  tiles: number;
}

export type BarItem =
  | (Base & { kind: "compartment"; id: string; dims: Dim[] } & CompartmentFacts)
  | (Base & { kind: "divider"; id: string; dims: Dim[] })
  | (Base & { kind: "setting"; label: string; value: string });

const dim = (v: number, big = false): Dim => ({ text: mm(v), big });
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
  const off = result.layout.dividers.filter((v) => {
    const cx = v.x + v.w / 2;
    const cy = v.y + v.d / 2;
    return v.seamMode === "off" && cx > f.x && cx < f.x + f.w && cy > f.y && cy < f.y + f.d;
  });
  if (!off.length) return { message };
  return { message, fix: () => off.reduce((layout, v) => setSeam(layout, v.id, "auto"), design.layout) };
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

/** A divider set to seam on that doesn't cross a whole tile; fixed by its auto seam. */
const seamNotPossible = (design: Design, dividerId: string): BarProblem => ({
  message: "Can't carry a seam: it doesn't cross a whole tile",
  fix: () => setSeam(design.layout, dividerId, "auto"),
});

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
 * Each compartment's name (by id) from its grid position: row = rank of its y
 * among the compartments' distinct y's (front first), column = rank of its x.
 */
export function gridNames(cells: readonly (Rect & { id: string })[]): Map<string, string> {
  const key = (v: number) => Math.round(v * 10);
  const ranks = (vs: number[]) => [...new Set(vs.map(key))].sort((a, b) => a - b);
  const ys = ranks(cells.map((c) => c.y));
  const xs = ranks(cells.map((c) => c.x));
  return new Map(cells.map((c) => [c.id, `r${ys.indexOf(key(c.y)) + 1}c${xs.indexOf(key(c.x)) + 1}`]));
}

/** "r1c2" before "r1c10" before "r2c1". */
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function barItems(design: Design, result: GenerateResult | undefined, problems: string[]): BarItem[] {
  if (!result) return problems.map(setting);
  const h = insertSize(design).h;
  const raw = layoutOf(design).compartments;
  const colors = compartmentColors(raw, design.wall);
  const cells = result.layout.compartments;
  // Ranked as laid out: seams shrink compartments on one side, which would split a row.
  const names = gridNames(raw);
  const items = new Map<string, Extract<BarItem, { kind: "compartment" }>>(
    cells.map((c) => [
      c.id,
      {
        kind: "compartment",
        key: `compartment:${c.id}`,
        id: c.id,
        name: names.get(c.id)!,
        color: colors.get(c.id)!,
        height: h,
        tiles: result.tiles.filter((t) => overlaps(t.footprint, c)).length,
        dims: [dim(c.w), dim(c.d)],
        problems: [],
      },
    ]),
  );
  const dividers = new Map<string, BarItem>();
  for (const w of result.warnings) {
    if (w.kind === "oversizeCompartment") {
      const c = cells.find((x) => x.id === w.compartmentId);
      const item = c && items.get(c.id);
      if (item) item.problems.push(oversizeCompartment(design, c, w));
    } else if (w.kind === "tileTooLarge") {
      // No tile cards: each compartment on the tile carries it.
      const t = result.tiles.find((x) => x.id === w.tileId);
      if (!t) continue;
      const p = tileTooLarge(design, result, t);
      for (const c of cells) if (overlaps(t.footprint, c)) items.get(c.id)!.problems.push(p);
    } else if (w.kind === "seamNotPossible") {
      const v = result.layout.dividers.find((x) => x.id === w.dividerId);
      if (!v || dividers.has(v.id)) continue;
      const length = v.axis === "x" ? v.d : v.w;
      dividers.set(v.id, { kind: "divider", key: `divider:${v.id}`, id: v.id, dims: [dim(length)], problems: [seamNotPossible(design, v.id)],
        model: { kind: "plate", length, h: v.effectiveHeight, colors: problemModelColors } });
    } else {
      const unhandled: never = w; // a new warning kind needs an item here
      void unhandled;
    }
  }
  for (const c of cells) {
    const item = items.get(c.id)!;
    const bad = item.problems.length > 0;
    item.model = { kind: "tray", w: c.w, d: c.d, h, colors: bad ? problemModelColors : compartmentModelColors(item.color), dividers: [] };
  }
  return [...[...items.values()].sort((a, b) => byName(a.name, b.name)), ...dividers.values()];
}
