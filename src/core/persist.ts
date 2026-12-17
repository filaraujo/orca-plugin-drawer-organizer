import { DEFAULTS, JUNCTION_STYLES, SEAM_WALLS, innerRegion, isRatio, type Design, type UserDefaults } from "./design.js";
import { toFree } from "./free.js";
import { NOTCH_SHAPES, type LayoutNode, type NotchShape, type Rect } from "./layout.js";

const LEGACY_DIVIDER = ["segments", "cuts", "parts", "links", "lock"] as const;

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

function unEmpty(node: any): any {
  if (!node || typeof node !== "object" || Array.isArray(node) || Array.isArray(node.free)) return node;
  if (node.kind === "cell") {
    const { empty: _e, ...rest } = node;
    return rest;
  }
  return Array.isArray(node.children) ? { ...node, children: node.children.map(unEmpty) } : node;
}

export const CURRENT_SCHEMA = 3;

export type Migration = (old: Record<string, any>) => Record<string, any>;

const MIGRATIONS: Record<number, Migration> = {
  1: (d) => d,
  2: (d) => d,
};

export function serializeDesign(d: Design): string {
  return JSON.stringify(d, null, 2) + "\n";
}

export function migrateDesign(
  raw: unknown,
  migrations: Record<number, Migration> = MIGRATIONS,
  target = CURRENT_SCHEMA,
): Record<string, any> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("A design must be a JSON object");
  let d = structuredClone(raw) as Record<string, any>;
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

export interface OpenedDesign {
  design: Design;
  simplified: boolean;
}

export const loadDesign = (input: string | unknown): Design => openDesign(input).design;

export function openDesign(input: string | unknown): OpenedDesign {
  const raw = typeof input === "string" ? JSON.parse(input) : input;
  const d = migrateDesign(raw);
  if (d.defaultDividerHeight === undefined) d.defaultDividerHeight = null;
  if (d.dividerDrop === undefined) d.dividerDrop = 0;
  if (d.defaultNotch === undefined) d.defaultNotch = { width: 25, depthRatio: 0.5 };
  if (d.defaultNotch && typeof d.defaultNotch === "object") {
    if (d.defaultNotch.shape === undefined) d.defaultNotch.shape = "u";
    if (d.defaultNotch.lip === undefined) d.defaultNotch.lip = 0;
  }
  if (d.junction === undefined) d.junction = { style: "none", size: DEFAULTS.junction.size };
  if (d.scoop === undefined) d.scoop = DEFAULTS.scoop;
  if (d.topEdge === undefined) d.topEdge = { ...DEFAULTS.topEdge };
  if (d.seamWall === undefined) d.seamWall = "full";
  const sized = [d.drawer?.w, d.drawer?.d, d.clearance?.x, d.clearance?.y, d.wall].every((n) => typeof n === "number" && Number.isFinite(n));
  const s = sanitizeLayout(d.layout, sized ? innerRegion(d as Design) : undefined, sized ? d.wall : undefined);
  d.layout = s.layout;
  return { design: d as Design, simplified: s.simplified };
}

const notchDefaults = (width: number, depthRatio: number, shape: NotchShape, lip: number) => ({ width, depthRatio, shape, lip: lip < width / 2 ? lip : 0 });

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
