// Design JSON schema v2: what the user edits and what gets saved.
import { computeLayout, mapDividers, mergeCells, mergedCells, regroupSplit, type Split, rootCell, splitCell, type Axis, type DividerBox, type EffectiveNotch, type LayoutNode, type NotchOverride, type NotchSize, type Position, type Rect } from "./layout.js";
import { MERGED_APART } from "./segments.js";

/** An edge finish: none, a chamfer or a round. */
export type JunctionStyle = "none" | "chamfer" | "round";
export const JUNCTION_STYLES: readonly JunctionStyle[] = ["none", "chamfer", "round"];
export interface Junction {
  style: JunctionStyle;
  /** Leg length along each face, mm. */
  size: number;
}

export interface Design {
  /** 2 since moved wall segments (#148); v1 files migrate unchanged. */
  schemaVersion: 3;
  name: string;
  /** Drawer inner size, mm. */
  drawer: { w: number; d: number; h: number };
  /** Printable bed size for this design, mm. */
  bed: { w: number; d: number };
  /** Kept free on every bed edge (brim, skirt, purge), mm. */
  bedMargin: number;
  /** Gap to the drawer per side on X and Y, and below the drawer's top on Z, mm. */
  clearance: { x: number; y: number; z: number };
  /** Gap between neighbouring tiles at a seam, mm. */
  tileGap: number;
  wall: number;
  floor: number;
  cornerRadius: number;
  /**
   * Height of dividers without their own override, from the tray bottom, mm.
   * null: `dividerDrop` below the outer wall top. Never taller than the outer walls.
   */
  defaultDividerHeight: number | null;
  /** How far below the outer wall top dividers stop when defaultDividerHeight is null, mm. */
  dividerDrop: number;
  /** Finger notch size for dividers with the notch on and no override of their own. */
  defaultNotch: NotchSize;
  /** Finish on the vertical inside corners where a divider meets a wall or another divider. */
  junction: Junction;
  /** Radius of the cove where the floor meets the walls and dividers, mm; 0 is off. */
  scoop: number;
  /** Finish on the top edges of the walls and dividers. */
  topEdge: Junction;
  /** Compartments: nested splits inside the tray. */
  layout: LayoutNode;
}

export const DEFAULTS = {
  bed: { w: 256, d: 256 },
  bedMargin: 5,
  clearance: { x: 1, y: 1.5, z: 2 },
  tileGap: 0.2,
  wall: 1.6,
  floor: 1.2,
  cornerRadius: 3,
  defaultDividerHeight: null,
  dividerDrop: 5,
  defaultNotch: { width: 25, depthRatio: 0.5 },
  junction: { style: "round", size: 2 },
  scoop: 0,
  topEdge: { style: "none", size: 0.6 },
} as const;

/** The settings a user keeps as defaults for new designs. */
export interface UserDefaults {
  /** The printer bed new designs start with, mm. */
  bed: { w: number; d: number };
  bedMargin: number;
  clearance: { x: number; y: number; z: number };
  tileGap: number;
  wall: number;
  floor: number;
  cornerRadius: number;
  defaultDividerHeight: number | null;
  dividerDrop: number;
  defaultNotch: NotchSize;
  junction: Junction;
  scoop: number;
  topEdge: Junction;
}

/** New designs start from `defaults` (the built-in DEFAULTS when omitted). */
export function newDesign(
  name: string,
  drawer: Design["drawer"],
  bed: Design["bed"],
  defaults: UserDefaults = DEFAULTS,
): Design {
  return {
    schemaVersion: 3,
    name,
    drawer: { ...drawer },
    bed: { ...bed },
    bedMargin: defaults.bedMargin,
    clearance: { ...defaults.clearance },
    tileGap: defaults.tileGap,
    wall: defaults.wall,
    floor: defaults.floor,
    cornerRadius: defaults.cornerRadius,
    defaultDividerHeight: defaults.defaultDividerHeight,
    dividerDrop: defaults.dividerDrop,
    defaultNotch: { ...defaults.defaultNotch },
    junction: { ...defaults.junction },
    scoop: defaults.scoop,
    topEdge: { ...defaults.topEdge },
    layout: rootCell(),
  };
}

/** The defaults part of a design (to keep a design's settings as the user's defaults). */
export function defaultsOf(d: Design): UserDefaults {
  return {
    bed: { ...d.bed },
    bedMargin: d.bedMargin,
    clearance: { ...d.clearance },
    tileGap: d.tileGap,
    wall: d.wall,
    floor: d.floor,
    cornerRadius: d.cornerRadius,
    defaultDividerHeight: d.defaultDividerHeight,
    dividerDrop: d.dividerDrop,
    defaultNotch: { ...d.defaultNotch },
    junction: { ...d.junction },
    scoop: d.scoop,
    topEdge: { ...d.topEdge },
  };
}

export class DesignError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid design: ${problems.join("; ")}`);
    this.name = "DesignError";
  }
}

/** A divider's height: its override, else the default, else the drop below the rim; capped at the outer walls. */
export function dividerHeight(d: Design, override: number | undefined): number {
  const outer = insertSize(d).h;
  return Math.min(override ?? d.defaultDividerHeight ?? outer - d.dividerDrop, outer);
}

/** A notch depth ratio: more than 0, less than 1 (a notch can't cut a divider through). */
export const isRatio = (v: unknown): v is number => typeof v === "number" && v > 0 && v < 1;

/** A divider's notch (width and depth in mm) when its notch is on, else null. */
export function dividerNotch(d: Design, height: number, notch: NotchOverride | undefined): EffectiveNotch | null {
  if (!notch) return null;
  return {
    width: notch.width ?? d.defaultNotch.width,
    depth: (notch.depthRatio ?? d.defaultNotch.depthRatio) * height,
  };
}

/** Outer size of the insert: drawer minus clearance. */
export function insertSize(d: Design) {
  return {
    w: d.drawer.w - 2 * d.clearance.x,
    d: d.drawer.d - 2 * d.clearance.y,
    h: d.drawer.h - d.clearance.z,
  };
}

/** The tray's inner region (inside the outer walls), in tile coordinates. */
export function innerRegion(d: Design): Rect {
  const size = insertSize(d);
  return { x: d.wall, y: d.wall, w: size.w - 2 * d.wall, d: size.d - 2 * d.wall };
}

/**
 * Whether compartments `ids` would merge into one floor (#182): side by side,
 * across a wall's segment or wherever the merged layout joins them (a jog
 * included). Their moved segments line up for the check, as a merge may do.
 */
export function canMerge(d: Design, ids: readonly string[]): boolean {
  const merged = computeLayout(mergeCells(d.layout, ids, d.wall, false), innerRegion(d), d.wall);
  return !merged.problems.some((p) => p.endsWith(MERGED_APART));
}

type LayoutDivider = Split["dividers"][number];

/**
 * Split cell `cellId` (#199): of a merged compartment too (#182), whose cells
 * the tree keeps apart. One divider across one of its cells leaves one part in
 * the compartment and the other a compartment of its own: the part that keeps
 * the compartment whole, and where both do, the one whose loss adds no wall
 * between them (the far side of an arm comes off clean). Null when neither
 * keeps it whole (a U cut at the strip joining its arms); a split that fails
 * for another reason comes back with its problems, as `splitCell`'s would. Moved segments and
 * part settings naming the compartment or the cell follow the stretch of wall
 * they stood on. Otherwise as `splitCell`.
 */
export function splitAt(d: Design, cellId: string, axis: Axis, positions: Position[]): LayoutNode | null {
  const split = splitCell(d.layout, cellId, axis, positions);
  const head = [...mergedCells(d.layout)].find(([, cells]) => cells.includes(cellId))?.[0];
  if (!head || positions.length !== 1) return split;
  const ids = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(ids));
  const had = new Set(ids(d.layout));
  const added = ids(split).find((id) => !had.has(id));
  if (!added) return split;
  const dividers = (n: LayoutNode): string[] => (n.kind === "cell" ? [] : [...n.dividers.map((v) => v.id), ...n.children.flatMap(dividers)]);
  const fresh = new Set(dividers(split).filter((id) => !dividers(d.layout).includes(id)));
  const carry = carrySegments(d, new Set([head, cellId, added]));
  // The compartment of its own in each: the new cell, or the old one leaving (renamed when it was the head).
  const options = [
    { layout: carry(split), alone: added },
    { layout: carry(regroupSplit(split, head, cellId, added)), alone: cellId === head ? added : cellId },
  ];
  // Best first: one that lays out, then one that puts up no new wall between them, then one
  // keeping more moved segments. One that fails only for another reason (a divider cut too short,
  // a slot) is still the split asked for: it comes back, problems and all, as a plain split does.
  const rank = (o: (typeof options)[number]) => {
    const l = computeLayout(o.layout, innerRegion(d), d.wall);
    const apart = l.problems.some((p) => p.endsWith(MERGED_APART));
    const wall = l.segments.some((s) => !fresh.has(s.dividerId) && s.cells.includes(head) && s.cells.includes(o.alone)) ? 1 : 0;
    const moved = l.segments.filter((s) => s.offset !== 0).length;
    return { apart, key: [apart ? 2 : l.problems.length ? 1 : 0, wall, -moved] };
  };
  const ranked = options.map((o) => ({ o, ...rank(o) }));
  if (ranked.every((r) => r.apart)) return null;
  const better = (a: number[], b: number[]) => {
    const i = a.findIndex((x, k) => x !== b[k]);
    return i >= 0 && a[i] < b[i];
  };
  return better(ranked[1].key, ranked[0].key) ? options[1].layout : options[0].layout;
}

/**
 * Moved segments and part settings (#188) naming any of `touched` in `d`, put
 * back on a split of it by where they stood: each goes to the compartments
 * either side of the stretch of its divider it covered (one entry per pair
 * found there, none when the stretch is gone). The others are kept as they were.
 */
function carrySegments(d: Design, touched: ReadonlySet<string>) {
  const region = innerRegion(d);
  const before = computeLayout(d.layout, region, d.wall).segments;
  const stored = new Map<string, LayoutDivider>();
  mapDividers(d.layout, (div) => (stored.set(div.id, div), div));
  const touches = (e: { cells: [string, string] }) => e.cells.some((c) => touched.has(c));
  return (root: LayoutNode): LayoutNode => {
    // The split laid out with only the entries that keep their names: where each stretch now stands.
    const kept = mapDividers(root, (div) => {
      const was = stored.get(div.id);
      const { segments: _s, parts: _p, ...rest } = div;
      const segments = (was?.segments ?? []).filter((e) => !touches(e));
      const parts = (was?.parts ?? []).filter((e) => !touches(e));
      return { ...rest, ...(segments.length && { segments }), ...(parts.length && { parts }) };
    });
    const after = computeLayout(kept, region, d.wall).segments;
    const pairsFor = (dividerId: string, cells: [string, string]) => {
      const key = cells.join("|");
      const stretches = before.filter((s) => s.dividerId === dividerId && s.cells.join("|") === key);
      return [
        ...new Set(
          after
            .filter((s) => s.dividerId === dividerId && stretches.some((o) => Math.min(o.to, s.to) - Math.max(o.from, s.from) > d.wall + 1e-6))
            .map((s) => s.cells.join("|")),
        ),
      ].map((k) => k.split("|") as [string, string]);
    };
    const carried = mapDividers(kept, (div) => {
      const was = stored.get(div.id);
      if (!was) return div;
      const carry = <T extends { cells: [string, string] }>(list: readonly T[] | undefined, own: readonly T[] | undefined) => {
        const out = [...(own ?? [])];
        for (const e of (list ?? []).filter(touches)) {
          for (const cells of pairsFor(div.id, e.cells)) {
            if (!out.some((o) => o.cells[0] === cells[0] && o.cells[1] === cells[1])) out.push({ ...e, cells });
          }
        }
        return out;
      };
      const { segments: _s, parts: _p, ...rest } = div;
      const segments = carry(was.segments, div.segments);
      const parts = carry(was.parts, div.parts);
      return { ...rest, ...(segments.length && { segments }), ...(parts.length && { parts }) };
    });
    // A stretch the split left unable to move at all (now an end segment, or too short) lines up
    // again. One that could move but not this far (a slot, no room) stays: the split is refused.
    let out = carried;
    for (let round = 0; round < 4; round++) {
      const bad = computeLayout(out, region, d.wall)
        .problems.map((p) => /^divider (\S+) segment (\S+) (?:can't move where|is [\d.]+ mm long, too short to move)/.exec(p))
        .filter((m): m is RegExpExecArray => !!m);
      if (!bad.length) break;
      const drop = (id: string, key: string) => bad.some((m) => m[1] === id && m[2] === key);
      out = mapDividers(out, (div) => {
        if (!div.segments?.some((e) => drop(div.id, e.cells.join("|")))) return div;
        const { segments, ...rest } = div;
        const left = segments.filter((e) => !drop(div.id, e.cells.join("|")));
        return left.length ? { ...rest, segments: left } : rest;
      });
    }
    return out;
  };
}

/** Compartments and dividers as laid out (before any seam shrinks them), tile coordinates. */
export function layoutOf(d: Design) {
  return computeLayout(d.layout, innerRegion(d), d.wall);
}

/** A divider centred on `position` (insert coordinates, mm) across compartment `cellId`. */
export function addDividerAtSeam(d: Design, cellId: string, axis: Axis, position: number): LayoutNode {
  const c = layoutOf(d).compartments.find((x) => x.id === cellId);
  if (!c) return d.layout;
  const u = position - d.wall / 2 - (axis === "x" ? c.x : c.y);
  return splitCell(d.layout, cellId, axis, [{ mm: Math.round(u * 1e6) / 1e6 }]);
}

/**
 * What is wrong with a wall's notch, if anything: a divider's, or one part's
 * of a divider cut at crossings (#188). `name` starts each problem
 * (`divider d3`, `divider d3 part c2|c5`), `length` is the wall's along it.
 */
function notchProblems(d: Design, name: string, height: number | undefined, notch: unknown, length: number): string[] {
  const n = notch as Record<string, unknown> | undefined;
  if (n === undefined) return [];
  if (!n || typeof n !== "object") return [`${name} notch must be an object`];
  const out: string[] = [];
  if (n.width !== undefined && !(typeof n.width === "number" && Number.isFinite(n.width) && n.width > 0)) {
    out.push(`${name} notch width must be greater than 0`);
  }
  if (n.depthRatio !== undefined && !isRatio(n.depthRatio)) {
    out.push(`${name} notch depth must be more than 0% and less than 100% of its height`);
  }
  if (out.length) return out;
  const h = dividerHeight(d, height);
  const built = dividerNotch(d, h, n as NotchOverride)!;
  if (built.width >= length) {
    out.push(`${name} notch ${built.width} mm is not narrower than the ${name.includes(" part ") ? "part" : "divider"} (${+length.toFixed(1)} mm)`);
  }
  if (h - built.depth <= d.floor) {
    out.push(`${name} notch reaches the floor: ${+built.depth.toFixed(1)} mm deep in a ${+h.toFixed(1)} mm divider (floor ${d.floor} mm)`);
  }
  return out;
}

/**
 * The walls a divider is built as, for checking: the divider itself, or each
 * part of one cut at crossings with settings of its own (#188).
 */
function builtWalls(v: DividerBox): { name: string; height?: number; notch?: NotchOverride; length: number }[] {
  if (!v.parts) return [{ name: `divider ${v.id}`, height: v.height, notch: v.notch, length: v.axis === "x" ? v.d : v.w }];
  // The divider's own notch on the part holding its middle is sized against the whole wall.
  return v.parts.map((p) =>
    p.notchOfDivider
      ? { name: `divider ${v.id}`, height: p.height, notch: p.notch, length: v.axis === "x" ? v.d : v.w }
      : { name: `divider ${v.id} part ${p.keys[0]}`, height: p.height, notch: p.notch, length: p.to - p.from },
  );
}

/** Throws a DesignError listing every problem; returns the design when valid. */
export function validateDesign(input: unknown): Design {
  const problems: string[] = [];
  const d = (input ?? {}) as Record<string, any>;
  const num = (path: string, value: unknown, min: "positive" | "nonNegative") => {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      problems.push(`${path} must be a number`);
      return false;
    }
    if (min === "positive" ? value <= 0 : value < 0) {
      problems.push(`${path} must be ${min === "positive" ? "greater than 0" : "0 or more"}`);
      return false;
    }
    return true;
  };

  const ratio = (path: string, value: unknown) =>
    isRatio(value) || (problems.push(`${path} must be more than 0 and less than 1`), false);

  if (d.schemaVersion !== 3) problems.push(`schemaVersion must be 3 (got ${JSON.stringify(d.schemaVersion)})`);
  if (typeof d.name !== "string") problems.push("name must be a string");
  const sizesOk = [
    num("drawer.w", d.drawer?.w, "positive"),
    num("drawer.d", d.drawer?.d, "positive"),
    num("drawer.h", d.drawer?.h, "positive"),
    num("bed.w", d.bed?.w, "positive"),
    num("bed.d", d.bed?.d, "positive"),
    num("bedMargin", d.bedMargin, "nonNegative"),
    num("clearance.x", d.clearance?.x, "nonNegative"),
    num("clearance.y", d.clearance?.y, "nonNegative"),
    num("clearance.z", d.clearance?.z, "nonNegative"),
    num("tileGap", d.tileGap, "nonNegative"),
    num("wall", d.wall, "positive"),
    num("floor", d.floor, "positive"),
    num("cornerRadius", d.cornerRadius, "nonNegative"),
    d.defaultDividerHeight == null || num("defaultDividerHeight", d.defaultDividerHeight, "positive"),
    num("dividerDrop", d.dividerDrop, "nonNegative"),
  ].every(Boolean);
  const notchOk = [
    num("defaultNotch.width", d.defaultNotch?.width, "positive"),
    ratio("defaultNotch.depthRatio", d.defaultNotch?.depthRatio),
  ].every(Boolean);
  if (!JUNCTION_STYLES.includes(d.junction?.style)) {
    problems.push(`junction.style must be one of ${JUNCTION_STYLES.join(", ")}`);
  }
  num("junction.size", d.junction?.size, "nonNegative");
  const scoopOk = num("scoop", d.scoop, "nonNegative");
  if (!JUNCTION_STYLES.includes(d.topEdge?.style)) {
    problems.push(`topEdge.style must be one of ${JUNCTION_STYLES.join(", ")}`);
  }
  if (num("topEdge.size", d.topEdge?.size, "nonNegative") && typeof d.wall === "number" && d.wall > 0 && d.topEdge.size > d.wall / 2) {
    problems.push(`topEdge.size ${d.topEdge.size} mm is more than half the wall (${d.wall} mm)`);
  }

  if (sizesOk && notchOk) {
    if (2 * d.bedMargin >= Math.min(d.bed.w, d.bed.d)) {
      problems.push(`bedMargin ${d.bedMargin} mm leaves no usable bed`);
    }
    const size = insertSize(d as Design);
    if (size.w <= 0 || size.d <= 0 || size.h <= 0) {
      problems.push(`clearance leaves no tray (insert would be ${size.w}×${size.d}×${size.h} mm)`);
    } else {
      if (2 * d.wall >= Math.min(size.w, size.d)) problems.push(`wall ${d.wall} mm leaves no room inside the tray`);
      if (d.floor >= size.h) problems.push(`floor ${d.floor} mm is not lower than the tray height ${size.h} mm`);
      if (scoopOk && d.floor + d.scoop >= size.h) problems.push(`scoop ${d.scoop} mm reaches the top of the tray`);
      if (2 * d.cornerRadius > Math.min(size.w, size.d)) {
        problems.push(`cornerRadius ${d.cornerRadius} mm is more than half the tray's shorter side`);
      }
      if (d.defaultDividerHeight != null && d.defaultDividerHeight <= d.floor) {
        problems.push(`defaultDividerHeight ${d.defaultDividerHeight} mm is not above the floor (${d.floor} mm)`);
      }
      if (d.defaultDividerHeight == null && size.h - d.dividerDrop <= d.floor) {
        problems.push(`dividerDrop ${d.dividerDrop} mm leaves dividers no higher than the floor (${d.floor} mm)`);
      }
      if (!problems.length) {
        const layout = computeLayout(d.layout, innerRegion(d as Design), d.wall);
        problems.push(...layout.problems);
        for (const v of layout.dividers) {
          for (const w of builtWalls(v)) {
            if (w.height !== undefined && w.height <= d.floor) {
              problems.push(`${w.name} height ${w.height} mm is not above the floor (${d.floor} mm)`);
            }
            problems.push(...notchProblems(d as Design, w.name, w.height, w.notch, w.length));
            if (scoopOk && d.scoop > 0 && d.floor + d.scoop >= dividerHeight(d as Design, w.height)) {
              problems.push(`scoop ${d.scoop} mm reaches the top of ${w.name}`);
            }
          }
        }
      }
    }
  }

  if (problems.length) throw new DesignError(problems);
  return d as Design;
}
