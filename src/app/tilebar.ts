// The tiles bar's items: one per tile, then one per compartment or divider with a
// problem; an invalid design gets one per problem. Each problem carries its short
// message (all the bar's wording lives here) and, when there is one, its fix as
// the layout it leads to. The core's long `message` strings stay for export.
import { addDividerAtSeam, insertSize, setSeam, type Design, type GenerateResult, type LayoutNode, type Rect, type Tile, type Warning } from "../core/index.js";
import { mm } from "./format.js";
import { problemModelColors, tileModelColors, type ModelSpec } from "./itemModel.js";
import { tileColors } from "./tiles.js";

export interface BarProblem {
  message: string;
  /** The layout after the fix. */
  fix?: () => LayoutNode;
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

export type BarItem =
  | (Base & { kind: "tile"; id: string; index: number; dims: Dim[]; rotated: boolean })
  | (Base & { kind: "compartment"; id: string; dims: Dim[] })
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

export function barItems(design: Design, result: GenerateResult | undefined, problems: string[]): BarItem[] {
  if (!result) return problems.map(setting);
  const bed = usableBed(design);
  const h = insertSize(design).h;
  const tooLarge = new Set(result.warnings.map((w) => (w.kind === "tileTooLarge" ? w.tileId : "")));
  /** The non-seam dividers over a tile, tile-local. */
  const inside = (f: Rect) =>
    result.layout.dividers
      .filter((v) => !v.seam && v.x < f.x + f.w && v.x + v.w > f.x && v.y < f.y + f.d && v.y + v.d > f.y)
      .map((v) => ({ x: v.x - f.x, y: v.y - f.y, w: v.w, d: v.d, h: v.effectiveHeight, axis: v.axis }));
  const items: BarItem[] = result.tiles.map((t, index) => {
    const bad = tooLarge.has(t.id);
    return {
      kind: "tile",
      key: `tile:${t.id}`,
      id: t.id,
      index,
      dims: [dim(t.footprint.w, bad && t.footprint.w > bed.w), dim(t.footprint.d, bad && t.footprint.d > bed.d)],
      rotated: t.rotated,
      problems: bad ? [tileTooLarge(design, result, t)] : [],
      model: { kind: "tray", w: t.footprint.w, d: t.footprint.d, h, colors: tileModelColors(tileColors(index).tint), dividers: inside(t.footprint) },
    };
  });
  const compartments = new Map<string, BarItem>();
  const dividers = new Map<string, BarItem>();
  for (const w of result.warnings) {
    if (w.kind === "oversizeCompartment") {
      const c = result.layout.compartments.find((x) => x.id === w.compartmentId);
      if (!c) continue;
      const item = compartments.get(c.id) ?? { kind: "compartment", key: `compartment:${c.id}`, id: c.id, dims: [dim(c.w), dim(c.d)], problems: [],
        model: { kind: "tray", w: c.w, d: c.d, h, colors: problemModelColors, dividers: [] } };
      item.problems.push(oversizeCompartment(design, c, w));
      compartments.set(c.id, item);
    } else if (w.kind === "seamNotPossible") {
      const v = result.layout.dividers.find((x) => x.id === w.dividerId);
      if (!v || dividers.has(v.id)) continue;
      const length = v.axis === "x" ? v.d : v.w;
      dividers.set(v.id, { kind: "divider", key: `divider:${v.id}`, id: v.id, dims: [dim(length)], problems: [seamNotPossible(design, v.id)],
        model: { kind: "plate", length, h: v.effectiveHeight, colors: problemModelColors } });
    } else if (w.kind !== "tileTooLarge") {
      const unhandled: never = w; // a new warning kind needs an item here
      void unhandled;
    }
  }
  return [...items, ...compartments.values(), ...dividers.values()];
}
