// Design JSON schema v2: what the user edits and what gets saved.
import { notchSpan } from "./notch.js";
import { computeLayout, NOTCH_SHAPES, rootCell, splitCell, type Axis, type DividerBox, type EffectiveNotch, type LayoutNode, type NotchOverride, type NotchSize, type Position, type Rect, type StretchNotch } from "./layout.js";
import { segmentKey, type WallSegment } from "./segments.js";

/** An edge finish: none, a chamfer or a round. */
export type JunctionStyle = "none" | "chamfer" | "round";
export const JUNCTION_STYLES: readonly JunctionStyle[] = ["none", "chamfer", "round"];

/** How thick each tile's wall at a tile seam is: a full wall, or half of one so the two back to back make one. */
export type SeamWall = "full" | "half";
export const SEAM_WALLS: readonly SeamWall[] = ["full", "half"];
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
  /** Each tile's wall at a tile seam: `wall` thick, or half that so the pair is one wall thick. */
  seamWall: SeamWall;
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
  /**
   * Each compartment's printed-piece letter, by compartment id (#230): the app keeps it as pieces
   * split, merge and move, so a piece keeps its letter and its tiles their names. Absent (older
   * files, new designs): pieces are lettered by grid position.
   */
  letters?: Record<string, string>;
  /** Finger notches on stretches of seams (#306), each centred on its own stretch. Absent: none. */
  stretchNotches?: StretchNotch[];
}

export const DEFAULTS = {
  bed: { w: 256, d: 256 },
  bedMargin: 5,
  clearance: { x: 1, y: 1.5, z: 2 },
  tileGap: 0.2,
  wall: 6,
  seamWall: "full",
  floor: 3,
  cornerRadius: 3,
  defaultDividerHeight: null,
  dividerDrop: 5,
  defaultNotch: { width: 50, depthRatio: 0.2, shape: "u", lip: 10 },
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
  seamWall: SeamWall;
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
    seamWall: defaults.seamWall,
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
    seamWall: d.seamWall,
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

/** How thick each tile's wall at a tile seam is, mm. */
export const seamWallThickness = (d: Pick<Design, "wall" | "seamWall">): number => (d.seamWall === "half" ? d.wall / 2 : d.wall);

/**
 * How much a compartment beside a tile seam loses on that side, mm: the seam's walls stand round
 * the tile gap on the divider's centreline, where a plain divider stood half a wall each side.
 */
export const seamShare = (d: Pick<Design, "wall" | "seamWall" | "tileGap">): number => d.tileGap / 2 + seamWallThickness(d) - d.wall / 2;

/** A divider's height: its override, else the default, else the drop below the rim; capped at the outer walls. */
export function dividerHeight(d: Design, override: number | undefined): number {
  const outer = insertSize(d).h;
  return Math.min(override ?? d.defaultDividerHeight ?? outer - d.dividerDrop, outer);
}

/** A notch depth ratio: more than 0, less than 1 (a notch can't cut a divider through). */
export const isRatio = (v: unknown): v is number => typeof v === "number" && v > 0 && v < 1;

/**
 * A divider's notch (width, depth and lip in mm) when its notch is on, else null. The lip is
 * capped to fit the notch it rounds (under half its width and its depth): a lip set for a full
 * divider still works on a low one.
 */
export function dividerNotch(d: Design, height: number, notch: NotchOverride | undefined): EffectiveNotch | null {
  if (!notch) return null;
  const width = notch.width ?? d.defaultNotch.width;
  const depth = (notch.depthRatio ?? d.defaultNotch.depthRatio) * height;
  const lip = notch.lip ?? d.defaultNotch.lip;
  return { width, depth, shape: notch.shape ?? d.defaultNotch.shape, lip: Math.min(lip, Math.round(0.9 * Math.min(width / 2, depth) * 10) / 10) };
}

/** A finger notch placed on a divider: `along` it (tile coordinates) at its centre, on a wall `length` long. */
export interface NotchAt {
  along: number;
  notch: NotchOverride;
  length: number;
  /** A stretch notch's segment keys (#306); absent for the divider's own notch, at its middle. */
  on?: string[];
}

/** The stretch `on` names: one divider's segments with those keys, from the first to the last. Null when none is left, or they lie on two dividers. */
export function stretchSpan(on: readonly string[], segments: readonly WallSegment[]): { dividerId: string; from: number; to: number } | null {
  const segs = segments.filter((s) => on.includes(segmentKey(s.cells)));
  if (!segs.length || segs.some((s) => s.dividerId !== segs[0].dividerId)) return null;
  return { dividerId: segs[0].dividerId, from: Math.min(...segs.map((s) => s.from)), to: Math.max(...segs.map((s) => s.to)) };
}

/**
 * Each divider's finger notches, by divider id: its own at its middle, and every stretch notch whose stretch lies on it
 * at that stretch's middle (#306). A stretch notch whose segments are gone is skipped.
 */
export function notchesAt(d: Design, laid: { dividers: readonly DividerBox[]; segments: readonly WallSegment[] }): Map<string, NotchAt[]> {
  const out = new Map<string, NotchAt[]>();
  const add = (id: string, n: NotchAt) => out.set(id, [...(out.get(id) ?? []), n]);
  for (const v of laid.dividers) {
    if (!v.notch) continue;
    const [s0, s1] = v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
    add(v.id, { along: (s0 + s1) / 2, notch: v.notch, length: s1 - s0 });
  }
  for (const { on, ...notch } of d.stretchNotches ?? []) {
    const span = stretchSpan(on, laid.segments);
    if (span) add(span.dividerId, { along: (span.from + span.to) / 2, notch, length: span.to - span.from, on });
  }
  return out;
}

/** The stretch notch on any of `keys` (#306), if one is. */
export const stretchNotchOn = (d: Design, keys: readonly string[]): StretchNotch | undefined => d.stretchNotches?.find((n) => n.on.some((k) => keys.includes(k)));

/** `d` with a finger notch on the stretch `keys` (#306), or none there (undefined). */
export function setStretchNotch(d: Design, keys: readonly string[], notch: NotchOverride | undefined): Design {
  const rest = (d.stretchNotches ?? []).filter((n) => !n.on.some((k) => keys.includes(k)));
  const all = notch ? [...rest, { ...notch, on: [...keys] }] : rest;
  const { stretchNotches: _old, ...plain } = d;
  return all.length ? { ...plain, stretchNotches: all } : plain;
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
 * Split cell `cellId` (#199), as `splitCell`: every compartment is a rectangle once opened
 * (#278), so no cell is merged into another.
 */
export function splitAt(d: Design, cellId: string, axis: Axis, positions: Position[]): LayoutNode | null {
  return splitCell(d.layout, cellId, axis, positions);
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
 * What is wrong with a divider's notch, if anything. `name` starts each problem
 * (`divider d3`), `length` is the wall's along it.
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
  if (n.shape !== undefined && !NOTCH_SHAPES.includes(n.shape as never)) out.push(`${name} notch shape must be one of ${NOTCH_SHAPES.join(", ")}`);
  if (n.lip !== undefined && !(typeof n.lip === "number" && Number.isFinite(n.lip) && n.lip >= 0)) out.push(`${name} notch lip must be 0 or more`);
  if (out.length) return out;
  const h = dividerHeight(d, height);
  const built = dividerNotch(d, h, n as NotchOverride)!;
  // Rounded lips widen the cut past the notch's width: the whole cut must fit the wall.
  const span = notchSpan(built);
  if (span >= length) {
    const what = span > built.width ? `${+span.toFixed(1)} mm with its lips` : `${built.width} mm`;
    out.push(`${name} notch ${what} is not narrower than the ${name.includes(" part ") ? "part" : "divider"} (${+length.toFixed(1)} mm)`);
  }
  if (h - built.depth <= d.floor) {
    out.push(`${name} notch reaches the floor: ${+built.depth.toFixed(1)} mm deep in a ${+h.toFixed(1)} mm divider (floor ${d.floor} mm)`);
  }
  return out;
}

/** The walls a divider is built as, for checking: the divider itself. */
function builtWalls(v: DividerBox): { name: string; height?: number; notch?: NotchOverride; length: number }[] {
  return [{ name: `divider ${v.id}`, height: v.height, notch: v.notch, length: v.axis === "x" ? v.d : v.w }];
}

/** What is wrong with the stretch notches (#306): each names its segments and fits its stretch. One whose segments are gone is no problem: nothing is cut. */
function stretchNotchProblems(d: Design, notches: unknown, laid: { dividers: readonly DividerBox[]; segments: readonly WallSegment[] }): string[] {
  if (notches === undefined) return [];
  if (!Array.isArray(notches)) return ["stretchNotches must be a list"];
  return notches.flatMap((n, k) => {
    const on = (n as { on?: unknown } | null)?.on;
    if (!Array.isArray(on) || !on.length || !on.every((x) => typeof x === "string")) return [`stretchNotches[${k}] on must be a list of wall segments`];
    const span = stretchSpan(on, laid.segments);
    const v = span && laid.dividers.find((x) => x.id === span.dividerId);
    const { on: _on, ...notch } = n as StretchNotch;
    return v ? notchProblems(d, `stretch notch ${on.join(", ")}`, v.height, notch, span.to - span.from).map((p) => p.replace("than the divider", "than the stretch")) : [];
  });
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
    NOTCH_SHAPES.includes(d.defaultNotch?.shape) || (problems.push(`defaultNotch.shape must be one of ${NOTCH_SHAPES.join(", ")}`), false),
    num("defaultNotch.lip", d.defaultNotch?.lip, "nonNegative"),
  ].every(Boolean);
  if (notchOk && d.defaultNotch.lip > 0 && d.defaultNotch.lip >= d.defaultNotch.width / 2) {
    problems.push(`defaultNotch.lip ${d.defaultNotch.lip} mm is not smaller than half the notch width (${d.defaultNotch.width / 2} mm)`);
  }
  if (!SEAM_WALLS.includes(d.seamWall)) problems.push(`seamWall must be one of ${SEAM_WALLS.join(", ")}`);
  if (!JUNCTION_STYLES.includes(d.junction?.style)) {
    problems.push(`junction.style must be one of ${JUNCTION_STYLES.join(", ")}`);
  }
  num("junction.size", d.junction?.size, "nonNegative");
  const scoopOk = num("scoop", d.scoop, "nonNegative");
  if (!JUNCTION_STYLES.includes(d.topEdge?.style)) {
    problems.push(`topEdge.style must be one of ${JUNCTION_STYLES.join(", ")}`);
  }
  if (num("topEdge.size", d.topEdge?.size, "nonNegative") && typeof d.wall === "number" && d.wall > 0) {
    // A seam's walls face open air on both sides, so the finish takes half of each.
    if (d.topEdge.size > d.wall / 2) problems.push(`topEdge.size ${d.topEdge.size} mm is more than half the wall (${d.wall} mm)`);
    else if (d.seamWall === "half" && d.topEdge.style !== "none" && d.topEdge.size > d.wall / 4) {
      problems.push(`topEdge.size ${d.topEdge.size} mm is more than half the seam wall (${d.wall / 2} mm)`);
    }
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
        problems.push(...stretchNotchProblems(d as Design, d.stretchNotches, layout));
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
