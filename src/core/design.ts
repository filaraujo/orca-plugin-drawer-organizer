import { notchSpan } from "./notch.js";
import { computeLayout, NOTCH_SHAPES, rootCell, setNotch, splitCell, type Axis, type DividerBox, type EffectiveNotch, type LayoutNode, type NotchOverride, type NotchSize, type Position, type Rect, type StretchNotch } from "./layout.js";
import { segmentKey, type WallSegment } from "./segments.js";

export type JunctionStyle = "none" | "chamfer" | "round";
export const JUNCTION_STYLES: readonly JunctionStyle[] = ["none", "chamfer", "round"];

export type SeamWall = "full" | "half";
export const SEAM_WALLS: readonly SeamWall[] = ["full", "half"];
export interface Junction {
  style: JunctionStyle;
  size: number;
}

export interface Design {
  schemaVersion: 3;
  name: string;
  drawer: { w: number; d: number; h: number };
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
  layout: LayoutNode;
  letters?: Record<string, string>;
  stretchNotches?: StretchNotch[];
}

export const DEFAULTS = {
  bed: { w: 256, d: 256 },
  bedMargin: 5,
  clearance: { x: 2, y: 2, z: 0 },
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

export interface UserDefaults {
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

export const seamWallThickness = (d: Pick<Design, "wall" | "seamWall">): number => (d.seamWall === "half" ? d.wall / 2 : d.wall);

export const seamShare = (d: Pick<Design, "wall" | "seamWall" | "tileGap">): number => d.tileGap / 2 + seamWallThickness(d) - d.wall / 2;

export function dividerHeight(d: Design, override: number | undefined): number {
  const outer = insertSize(d).h;
  return Math.min(override ?? d.defaultDividerHeight ?? outer - d.dividerDrop, outer);
}

export const isRatio = (v: unknown): v is number => typeof v === "number" && v > 0 && v < 1;

export function dividerNotch(d: Design, height: number, notch: NotchOverride | undefined): EffectiveNotch | null {
  if (!notch) return null;
  const width = notch.width ?? d.defaultNotch.width;
  const depth = (notch.depthRatio ?? d.defaultNotch.depthRatio) * height;
  const lip = notch.lip ?? d.defaultNotch.lip;
  return { width, depth, shape: notch.shape ?? d.defaultNotch.shape, lip: Math.min(lip, Math.round(0.9 * Math.min(width / 2, depth) * 10) / 10) };
}

/** Of the divider (or stretch) a new notch goes on, the share its span (width and lips) may take. */
export const NOTCH_FIT = 0.8;

/**
 * The notch a divider (or stretch) `length` mm long and `height` mm tall gets when one is added: Design's (`{}`) when it
 * fits, else the widest whole-mm width whose span takes at most `NOTCH_FIT` of it. Too short for that, the widest that
 * still builds (span under `length`); Design's when not even 1 mm builds.
 */
export function fittedNotch(d: Design, height: number, length: number): NotchOverride {
  const span = (width: number) => notchSpan(dividerNotch(d, height, { width })!);
  if (span(d.defaultNotch.width) <= length * NOTCH_FIT) return {};
  const widest = (fits: (s: number) => boolean) => {
    for (let width = Math.floor(Math.min(d.defaultNotch.width, length)); width >= 1; width--) if (fits(span(width))) return width;
    return 0;
  };
  const width = widest((s) => s <= length * NOTCH_FIT) || widest((s) => s < length);
  return width ? { width } : {};
}

export interface NotchAt {
  along: number;
  notch: NotchOverride;
  length: number;
  on?: string[];
}

export function stretchSpan(on: readonly string[], segments: readonly WallSegment[]): { dividerId: string; from: number; to: number } | null {
  const segs = segments.filter((s) => on.includes(segmentKey(s.cells)));
  if (!segs.length || segs.some((s) => s.dividerId !== segs[0].dividerId)) return null;
  return { dividerId: segs[0].dividerId, from: Math.min(...segs.map((s) => s.from)), to: Math.max(...segs.map((s) => s.to)) };
}

/**
 * Where a stretch notch cuts: one notch per compartment along the stretch, each centred on the length its wall segment's
 * two compartments share (#455). A segment takes one when it is a whole compartment's length of the seam on at least one
 * side: a compartment loses its notch only where a divider from the other side meets the seam inside it, and one facing
 * several whole compartments holds a notch for each (#560).
 */
export function stretchSpans(on: readonly string[], segments: readonly WallSegment[]): { dividerId: string; from: number; to: number }[] {
  const span = stretchSpan(on, segments);
  if (!span) return [];
  const own = segments.filter((s) => s.dividerId === span.dividerId);
  // Counted along the whole seam line, not just this stretch or this wall (free pieces have a wall per pair of pieces),
  // so a compartment that meets two stretches or two walls in line is still seen to be met inside its length.
  const at = (s: WallSegment) => (s.axis === "x" ? s.rect.x : s.rect.y);
  const along = new Map<string, number>();
  for (const s of segments) {
    if (s.axis !== own[0].axis || Math.abs(at(s) - at(own[0])) > 1e-6) continue;
    for (const c of s.cells) along.set(c, (along.get(c) ?? 0) + 1);
  }
  return own
    .filter((s) => on.includes(segmentKey(s.cells)) && s.cells.some((c) => along.get(c) === 1))
    .sort((a, b) => a.from - b.from)
    .map((s) => ({ dividerId: s.dividerId, from: s.facing[0], to: s.facing[1] }));
}

/**
 * The run a plain divider's notch is centred on and a new one fitted to: from the first to the last of the lengths its
 * compartments share, which `builtSegments` gives as built (#562). The divider's own run when it has no compartment on
 * one side.
 */
export function notchRun(v: DividerBox, segments: readonly WallSegment[]): [number, number] {
  const own = segments.filter((s) => s.dividerId === v.id);
  if (!own.length) return v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
  return [Math.min(...own.map((s) => s.facing[0])), Math.max(...own.map((s) => s.facing[1]))];
}

/** Where a wall seam's own notch cuts (a seam between just two pieces is picked whole): as `stretchSpans` over all of it. */
export function seamSpans(dividerId: string, segments: readonly WallSegment[]) {
  return stretchSpans(segments.filter((s) => s.dividerId === dividerId).map((s) => segmentKey(s.cells)), segments);
}

export interface NotchesAt {
  placed: Map<string, NotchAt[]>;
  /** Notches left out because another divider meets theirs inside the notch (a T). */
  off: Map<string, NotchAt[]>;
}

/** Spans along `v` where another divider meets it, widened to the doubled walls of a seam. */
function tJoints(v: DividerBox, dividers: readonly DividerBox[], widen: (id: string) => number): [number, number][] {
  const [a0, a1] = v.axis === "x" ? [v.x, v.x + v.w] : [v.y, v.y + v.d];
  return dividers.flatMap((r) => {
    if (r.axis === v.axis) return [];
    const [r0, r1, b0, b1] = r.axis === "x" ? [r.y, r.y + r.d, r.x, r.x + r.w] : [r.x, r.x + r.w, r.y, r.y + r.d];
    if (r1 < a0 - 1e-6 || r0 > a1 + 1e-6) return [];
    const w = widen(r.id);
    return [[b0 - w, b1 + w] as [number, number]];
  });
}

/**
 * Each divider's notches, at the middle of the lengths `laid.segments` give as shared (`facing`): pass `builtSegments`
 * for where they are cut, since a compartment beside a seam is built shorter than the layout draws it (#562).
 */
export function notchesAt(d: Design, laid: { dividers: readonly DividerBox[]; segments: readonly WallSegment[] }, seams: ReadonlySet<string> = new Set()): NotchesAt {
  const placed = new Map<string, NotchAt[]>();
  const off = new Map<string, NotchAt[]>();
  const byId = new Map(laid.dividers.map((v) => [v.id, v]));
  const share = Math.max(0, seamShare(d));
  const widen = (id: string) => (seams.has(id) ? share : 0);
  const add = (id: string, n: NotchAt) => {
    const v = byId.get(id)!;
    const half = notchSpan(dividerNotch(d, dividerHeight(d, v.height), n.notch)!) / 2;
    const hit = tJoints(v, laid.dividers, widen).some(([b0, b1]) => Math.min(b1, n.along + half) - Math.max(b0, n.along - half) > 1e-6);
    const into = hit ? off : placed;
    into.set(id, [...(into.get(id) ?? []), n]);
  };
  for (const v of laid.dividers) {
    if (!v.notch) continue;
    if (v.seamMode === "on" || seams.has(v.id)) {
      for (const span of seamSpans(v.id, laid.segments)) add(v.id, { along: (span.from + span.to) / 2, notch: v.notch, length: span.to - span.from });
      continue;
    }
    const [s0, s1] = notchRun(v, laid.segments);
    add(v.id, { along: (s0 + s1) / 2, notch: v.notch, length: s1 - s0 });
  }
  for (const { on, ...notch } of d.stretchNotches ?? []) {
    for (const span of stretchSpans(on, laid.segments)) add(span.dividerId, { along: (span.from + span.to) / 2, notch, length: span.to - span.from, on });
  }
  return { placed, off };
}

export const stretchNotchOn = (d: Design, keys: readonly string[]): StretchNotch | undefined => d.stretchNotches?.find((n) => n.on.some((k) => keys.includes(k)));

export function setStretchNotch(d: Design, keys: readonly string[], notch: NotchOverride | undefined): Design {
  const rest = (d.stretchNotches ?? []).filter((n) => !n.on.some((k) => keys.includes(k)));
  const all = notch ? [...rest, { ...notch, on: [...keys] }] : rest;
  const { stretchNotches: _old, ...plain } = d;
  return all.length ? { ...plain, stretchNotches: all } : plain;
}

/**
 * A seam's own notch, set while it parted just two pieces, moved onto its `stretches` now that it parts more: each
 * stretch without a notch of its own takes it, and the seam keeps none. The same notches are cut; each stretch can then
 * change or drop its own (#560).
 */
export function seamNotchToStretches(d: Design, id: string, stretches: readonly (readonly string[])[]): Design {
  const notch = layoutOf(d).dividers.find((v) => v.id === id)?.notch;
  if (!notch) return d;
  let out: Design = { ...d, layout: setNotch(d.layout, id, undefined) };
  for (const keys of stretches) if (!stretchNotchOn(out, keys)) out = setStretchNotch(out, keys, notch);
  return out;
}

export function insertSize(d: Design) {
  return {
    w: d.drawer.w - 2 * d.clearance.x,
    d: d.drawer.d - 2 * d.clearance.y,
    h: d.drawer.h - d.clearance.z,
  };
}

export function innerRegion(d: Design): Rect {
  const size = insertSize(d);
  return { x: d.wall, y: d.wall, w: size.w - 2 * d.wall, d: size.d - 2 * d.wall };
}

export function splitAt(d: Design, cellId: string, axis: Axis, positions: Position[]): LayoutNode | null {
  return splitCell(d.layout, cellId, axis, positions);
}

export function layoutOf(d: Design) {
  return computeLayout(d.layout, innerRegion(d), d.wall);
}

export function addDividerAtSeam(d: Design, cellId: string, axis: Axis, position: number): LayoutNode {
  const c = layoutOf(d).compartments.find((x) => x.id === cellId);
  if (!c) return d.layout;
  const u = position - d.wall / 2 - (axis === "x" ? c.x : c.y);
  return splitCell(d.layout, cellId, axis, [{ mm: Math.round(u * 1e6) / 1e6 }]);
}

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
  const span = notchSpan(built);
  const mm1 = (v: number) => +v.toFixed(1);
  // A size the notch takes from the defaults is the default's problem: it names that setting, so the
  // Design tab shows it on the field, and the strip can offer this divider a size of its own (#454).
  if (span >= length) {
    const what = span > built.width ? `${mm1(span)} mm with its lips` : `${mm1(built.width)} mm`;
    const noun = name.includes(" part ") ? "part" : name.startsWith("stretch ") ? "stretch" : "divider";
    out.push(
      n.width === undefined
        ? `defaultNotch.width ${d.defaultNotch.width} mm is too wide for ${name} (${what} in a ${mm1(length)} mm ${noun})`
        : `${name} notch ${what} is not narrower than the ${noun} (${mm1(length)} mm)`,
    );
  }
  if (h - built.depth <= d.floor) {
    const how = `${mm1(built.depth)} mm deep in a ${mm1(h)} mm divider, floor ${d.floor} mm`;
    out.push(
      n.depthRatio === undefined
        ? `defaultNotch.depthRatio is too deep for ${name}: it reaches the floor (${how})`
        : `${name} notch reaches the floor: ${how.replace(/, floor (.*)$/, " (floor $1)")}`,
    );
  }
  return out;
}

/**
 * The notch override that makes divider `id`'s notch fit when the size it takes from the defaults
 * doesn't (#454): its own width, the one `fittedNotch` gives a new notch on it, and its own depth,
 * the deepest 5 % step clear of the floor. Undefined when it already fits or neither can be fitted.
 */
export function fitDividerNotch(d: Design, id: string): NotchOverride | undefined {
  const v = layoutOf(d).dividers.find((x) => x.id === id);
  if (!v?.notch) return undefined;
  const h = dividerHeight(d, v.height);
  const length = v.axis === "x" ? v.d : v.w;
  const out: NotchOverride = { ...v.notch };
  const built = dividerNotch(d, h, out)!;
  if (out.width === undefined && notchSpan(built) >= length) {
    const { width } = fittedNotch(d, h, length);
    if (width !== undefined) out.width = width;
  }
  if (out.depthRatio === undefined && h - built.depth <= d.floor) {
    const r = Math.floor((20 * (h - d.floor)) / h - 1e-9) / 20;
    if (r > 0) out.depthRatio = r;
  }
  return out.width === v.notch.width && out.depthRatio === v.notch.depthRatio ? undefined : out;
}

function builtWalls(v: DividerBox): { name: string; height?: number; notch?: NotchOverride; length: number }[] {
  return [{ name: `divider ${v.id}`, height: v.height, notch: v.notch, length: v.axis === "x" ? v.d : v.w }];
}

function stretchNotchProblems(d: Design, notches: unknown, laid: { dividers: readonly DividerBox[]; segments: readonly WallSegment[] }): string[] {
  if (notches === undefined) return [];
  if (!Array.isArray(notches)) return ["stretchNotches must be a list"];
  return notches.flatMap((n, k) => {
    const on = (n as { on?: unknown } | null)?.on;
    if (!Array.isArray(on) || !on.length || !on.every((x) => typeof x === "string")) return [`stretchNotches[${k}] on must be a list of wall segments`];
    // Checked against the whole stretch: a notch too wide for one compartment's segment meets the dividers at its ends
    // and is left out there (a T), so an older file with a stretch-wide notch still loads.
    const span = stretchSpan(on, laid.segments);
    const v = span && laid.dividers.find((x) => x.id === span.dividerId);
    const { on: _on, ...notch } = n as StretchNotch;
    return v ? notchProblems(d, `stretch notch ${on.join(", ")}`, v.height, notch, span.to - span.from).map((p) => p.replace("than the divider", "than the stretch")) : [];
  });
}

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
