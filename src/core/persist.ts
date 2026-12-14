// Design and defaults JSON: what is written to disk and read back.
//
// Loading never validates geometry (an invalid design still opens, so the
// editor can show its problems); it parses, migrates old schema versions up to
// the current one, fills fields that newer versions added with defaults, and
// simplifies what older versions stored that this one no longer makes
// (`sanitizeLayout`, #278).
import { DEFAULTS, JUNCTION_STYLES, SEAM_WALLS, innerRegion, isRatio, type Design, type UserDefaults } from "./design.js";
import { toFree } from "./free.js";
import { NOTCH_SHAPES, type LayoutNode, type NotchShape, type Rect } from "./layout.js";

/** Fields older versions stored on a divider that this one no longer reads: moved segments, crossing cuts, part settings, crossing links, seam locks. */
const LEGACY_DIVIDER = ["segments", "cuts", "parts", "links", "lock"] as const;

/**
 * An older file's layout as this version makes layouts (#278), its fields stripped, no geometry
 * searched: every divider without moved segments, crossing cuts, part settings, crossing links or
 * seam locks (#148, #181, #188, #214), every cell without `into` (#182), walls in line and merges
 * undone. Gaps on a tree of splits (#202, before #214) make it a free root (`toFree`, `region` and
 * `t` given); where that can't be, they are compartments again. Raw JSON: anything else is left as
 * it is, for the layout to report. `simplified`: something was stripped or converted.
 */
export function sanitizeLayout(layout: unknown, region?: Rect, t?: number): { layout: unknown; simplified: boolean } {
  let simplified = false;
  let gaps = false;
  const strip = (node: any, inFree: boolean): any => {
    if (!node || typeof node !== "object" || Array.isArray(node)) return node;
    if (node.kind === "cell") {
      const out = { ...node };
      if ("into" in out) (delete out.into, (simplified = true));
      if (out.empty !== undefined && !inFree) gaps = true;
      return out;
    }
    const out = { ...node };
    if (Array.isArray(out.dividers)) {
      out.dividers = out.dividers.map((d: any) => {
        if (!d || typeof d !== "object") return d;
        const next = { ...d };
        for (const key of LEGACY_DIVIDER) if (key in next) (delete next[key], (simplified = true));
        return next;
      });
    }
    // A free root's pieces are trees of their own: a gap there is a free root's, never a tree's.
    const free = Array.isArray(out.free);
    if (Array.isArray(out.children)) out.children = out.children.map((c: any) => strip(c, inFree || free));
    return out;
  };
  let out = strip(layout, false);
  if (gaps) {
    simplified = true;
    const freed = region && t !== undefined ? toFree(out as LayoutNode, region, t) : null;
    out = freed ?? unEmpty(out);
  }
  return { layout: out, simplified };
}

/** A tree's gaps made compartments again (outside a free root). */
function unEmpty(node: any): any {
  if (!node || typeof node !== "object" || Array.isArray(node) || Array.isArray(node.free)) return node;
  if (node.kind === "cell") {
    const { empty: _e, ...rest } = node;
    return rest;
  }
  return Array.isArray(node.children) ? { ...node, children: node.children.map(unEmpty) } : node;
}

export const CURRENT_SCHEMA = 3;

/** Upgrades a design object from version `from` to `from + 1`. */
export type Migration = (old: Record<string, any>) => Record<string, any>;

/**
 * Migrations by the version they upgrade from. Add one here with every
 * schemaVersion bump: MIGRATIONS[1] turns a v1 design into v2, and so on.
 */
const MIGRATIONS: Record<number, Migration> = {
  // v2 adds moved wall segments (`segments` on a divider, #148). A v1 layout is
  // a v2 layout with every segment in line, so nothing changes; the bump makes
  // an older plugin refuse a v2 file instead of opening it with straight walls.
  1: (d) => d,
  // v3 adds free pieces (`free` on the root split): a v2 tree is a v3 layout as it is; a
  // layout turns free when a piece's wall is dragged where no tree of splits can hold it.
  2: (d) => d,
};

/** Stable, readable JSON for a design (same design → same text). */
export function serializeDesign(d: Design): string {
  return JSON.stringify(d, null, 2) + "\n";
}

/** Bring a parsed design up to `target`, one version at a time. */
export function migrateDesign(
  raw: unknown,
  migrations: Record<number, Migration> = MIGRATIONS,
  target = CURRENT_SCHEMA,
): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("A design must be a JSON object");
  let d = structuredClone(raw) as Record<string, any>;
  // Files from before schemaVersion existed count as version 0.
  let version = d.schemaVersion ?? 0;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    throw new Error(`Unknown schemaVersion ${JSON.stringify(d.schemaVersion)}`);
  }
  if (version > target) {
    throw new Error(`This design was saved by a newer version of the plugin (schemaVersion ${version}); update the plugin to open it`);
  }
  while (version < target) {
    const step = migrations[version];
    if (!step) throw new Error(`No migration from schemaVersion ${version}`);
    d = step(d);
    d.schemaVersion = ++version;
  }
  return d;
}

/**
 * A design opened (`openDesign`): `simplified` when it was saved by an older version with shapes
 * this one no longer makes (stepped walls, merged compartments, crossing cuts or links, gaps on a
 * tree), now simplified (`sanitizeLayout`, #278).
 */
export interface OpenedDesign {
  design: Design;
  simplified: boolean;
}

/** Parse design JSON (text or object), migrate it, and fill missing optional fields. */
export const loadDesign = (input: string | unknown): Design => openDesign(input).design;

/** `loadDesign`, telling whether an older file's layout was simplified, for the app to say so. */
export function openDesign(input: string | unknown): OpenedDesign {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  const d = migrateDesign(raw);
  // Fields added within schema v1, absent from older files.
  if (d.defaultDividerHeight === undefined) d.defaultDividerHeight = null;
  // Dividers used to be full height; keep older files as they were.
  if (d.dividerDrop === undefined) d.dividerDrop = 0;
  // Notches used to be a sharp U; keep older files as they were.
  // Files from before notch defaults were cut 25 mm wide, half the height deep (#300 moved the default).
  if (d.defaultNotch === undefined) d.defaultNotch = { width: 25, depthRatio: 0.5 };
  if (d.defaultNotch && typeof d.defaultNotch === "object") {
    if (d.defaultNotch.shape === undefined) d.defaultNotch.shape = "u";
    if (d.defaultNotch.lip === undefined) d.defaultNotch.lip = 0;
  }
  // Junctions used to be square; keep older files as they were.
  if (d.junction === undefined) d.junction = { style: "none", size: DEFAULTS.junction.size };
  // Floors and tops used to be square.
  if (d.scoop === undefined) d.scoop = DEFAULTS.scoop;
  if (d.topEdge === undefined) d.topEdge = { ...DEFAULTS.topEdge };
  // Seam walls used to be full walls.
  if (d.seamWall === undefined) d.seamWall = "full";
  // A design without the sizes to lay it out keeps its tree gaps as compartments: toFree needs them.
  const sized = [d.drawer?.w, d.drawer?.d, d.clearance?.x, d.clearance?.y, d.wall].every((n) => typeof n === "number" && Number.isFinite(n));
  // Any version: a v3 file can hold an older version's shapes too.
  const s = sanitizeLayout(d.layout, sized ? innerRegion(d as Design) : undefined, sized ? d.wall : undefined);
  d.layout = s.layout;
  return { design: d as Design, simplified: s.simplified };
}

/** A default notch; a lip too big for the width is dropped, or every new design would be invalid. */
const notchDefaults = (width: number, depthRatio: number, shape: NotchShape, lip: number) => ({ width, depthRatio, shape, lip: lip < width / 2 ? lip : 0 });

/** User defaults from storage: any missing or invalid field falls back to the built-in default. */
export function loadDefaults(raw: unknown): UserDefaults {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const pick = (v: unknown, fallback: number, min: "positive" | "nonNegative") =>
    typeof v === "number" && Number.isFinite(v) && (min === "positive" ? v > 0 : v >= 0) ? v : fallback;
  const h = r.defaultDividerHeight;
  return {
    bed: {
      w: pick(r.bed?.w, DEFAULTS.bed.w, "positive"),
      d: pick(r.bed?.d, DEFAULTS.bed.d, "positive"),
    },
    bedMargin: pick(r.bedMargin, DEFAULTS.bedMargin, "nonNegative"),
    clearance: {
      x: pick(r.clearance?.x, DEFAULTS.clearance.x, "nonNegative"),
      y: pick(r.clearance?.y, DEFAULTS.clearance.y, "nonNegative"),
      z: pick(r.clearance?.z, DEFAULTS.clearance.z, "nonNegative"),
    },
    tileGap: pick(r.tileGap, DEFAULTS.tileGap, "nonNegative"),
    wall: pick(r.wall, DEFAULTS.wall, "positive"),
    seamWall: SEAM_WALLS.includes(r.seamWall) ? r.seamWall : DEFAULTS.seamWall,
    floor: pick(r.floor, DEFAULTS.floor, "positive"),
    cornerRadius: pick(r.cornerRadius, DEFAULTS.cornerRadius, "nonNegative"),
    defaultDividerHeight: typeof h === "number" && Number.isFinite(h) && h > 0 ? h : null,
    dividerDrop: pick(r.dividerDrop, DEFAULTS.dividerDrop, "nonNegative"),
    defaultNotch: notchDefaults(
      pick(r.defaultNotch?.width, DEFAULTS.defaultNotch.width, "positive"),
      isRatio(r.defaultNotch?.depthRatio) ? r.defaultNotch.depthRatio : DEFAULTS.defaultNotch.depthRatio,
      NOTCH_SHAPES.includes(r.defaultNotch?.shape) ? r.defaultNotch.shape : DEFAULTS.defaultNotch.shape,
      pick(r.defaultNotch?.lip, DEFAULTS.defaultNotch.lip, "nonNegative"),
    ),
    junction: {
      style: JUNCTION_STYLES.includes(r.junction?.style) ? r.junction.style : DEFAULTS.junction.style,
      size: pick(r.junction?.size, DEFAULTS.junction.size, "nonNegative"),
    },
    scoop: pick(r.scoop, DEFAULTS.scoop, "nonNegative"),
    topEdge: {
      style: JUNCTION_STYLES.includes(r.topEdge?.style) ? r.topEdge.style : DEFAULTS.topEdge.style,
      size: pick(r.topEdge?.size, DEFAULTS.topEdge.size, "nonNegative"),
    },
  };
}
