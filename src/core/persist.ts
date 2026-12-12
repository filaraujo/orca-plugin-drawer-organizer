// Design and defaults JSON: what is written to disk and read back.
//
// Loading never validates geometry (an invalid design still opens, so the
// editor can show its problems); it parses, migrates old schema versions up to
// the current one, fills fields that newer versions added with defaults, splits
// an older file's non-rectangular compartments into rectangles (#264), and
// straightens its stepped walls (#266).
import { DEFAULTS, JUNCTION_STYLES, innerRegion, isRatio, type Design, type UserDefaults } from "./design.js";
import { rectangularLayout } from "./rectangles.js";
import { straightLayout } from "./straighten.js";
import { toFree } from "./free.js";
import { isFree, type LayoutNode } from "./layout.js";

/** Whether a tree of splits (not a free root) holds a gap. */
const treeGaps = (n: LayoutNode): boolean => !isFree(n) && (n.kind === "cell" ? !!n.empty : n.children.some(treeGaps));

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
 * A design opened (`openDesign`), and the compartments of an older file that changed shape: where
 * its stepped walls couldn't be straightened with every compartment kept (a pinwheel, an L that
 * couldn't be split), the walls are put back in line and the merges undone (#266, #278).
 */
export interface OpenedDesign {
  design: Design;
  reshaped: string[];
}

/** Parse design JSON (text or object), migrate it, and fill missing optional fields. */
export const loadDesign = (input: string | unknown): Design => openDesign(input).design;

/** `loadDesign`, telling which compartments of an older file changed shape, for the app to say so. */
export function openDesign(input: string | unknown): OpenedDesign {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  const d = migrateDesign(raw);
  // Fields added within schema v1, absent from older files.
  if (d.defaultDividerHeight === undefined) d.defaultDividerHeight = null;
  // Dividers used to be full height; keep older files as they were.
  if (d.dividerDrop === undefined) d.dividerDrop = 0;
  if (d.defaultNotch === undefined) d.defaultNotch = { ...DEFAULTS.defaultNotch };
  // Junctions used to be square; keep older files as they were.
  if (d.junction === undefined) d.junction = { style: "none", size: DEFAULTS.junction.size };
  // Floors and tops used to be square.
  if (d.scoop === undefined) d.scoop = DEFAULTS.scoop;
  if (d.topEdge === undefined) d.topEdge = { ...DEFAULTS.topEdge };
  let reshaped: string[] = [];
  // A design without the sizes to lay it out opens as it is: the editor shows its problems.
  const sized = [d.drawer?.w, d.drawer?.d, d.clearance?.x, d.clearance?.y, d.wall].every((n) => typeof n === "number" && Number.isFinite(n));
  // Any version: a v3 file saved before #264 can hold Ls and steps too.
  if (sized && d.layout && typeof d.layout === "object") {
    const region = innerRegion(d as Design);
    const s = straightLayout(rectangularLayout(d.layout, region, d.wall).layout, region, d.wall);
    reshaped = s.reshaped;
    // Gaps on a tree (#202, before #214): a free root holds them now.
    d.layout = treeGaps(s.layout) ? (toFree(s.layout, region, d.wall) ?? s.layout) : s.layout;
  }
  return { design: d as Design, reshaped };
}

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
    floor: pick(r.floor, DEFAULTS.floor, "positive"),
    cornerRadius: pick(r.cornerRadius, DEFAULTS.cornerRadius, "nonNegative"),
    defaultDividerHeight: typeof h === "number" && Number.isFinite(h) && h > 0 ? h : null,
    dividerDrop: pick(r.dividerDrop, DEFAULTS.dividerDrop, "nonNegative"),
    defaultNotch: {
      width: pick(r.defaultNotch?.width, DEFAULTS.defaultNotch.width, "positive"),
      depthRatio: isRatio(r.defaultNotch?.depthRatio) ? r.defaultNotch.depthRatio : DEFAULTS.defaultNotch.depthRatio,
    },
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
