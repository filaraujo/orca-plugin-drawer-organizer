// Design JSON schema v1: what the user edits and what gets saved.
import { computeLayout, rootCell, type LayoutNode, type Rect } from "./layout.js";

export interface Design {
  schemaVersion: 1;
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
   * null: as tall as the outer walls. Never taller than the outer walls.
   */
  defaultDividerHeight: number | null;
  /** Compartments: nested splits inside the tray. */
  layout: LayoutNode;
}

export const DEFAULTS = {
  bedMargin: 5,
  clearance: { x: 1, y: 1.5, z: 2 },
  tileGap: 0.2,
  wall: 1.6,
  floor: 1.2,
  cornerRadius: 3,
  defaultDividerHeight: null,
} as const;

/** The settings a user keeps as defaults for new designs. */
export interface UserDefaults {
  bedMargin: number;
  clearance: { x: number; y: number; z: number };
  tileGap: number;
  wall: number;
  floor: number;
  cornerRadius: number;
  defaultDividerHeight: number | null;
}

/** New designs start from `defaults` (the built-in DEFAULTS when omitted). */
export function newDesign(
  name: string,
  drawer: Design["drawer"],
  bed: Design["bed"],
  defaults: UserDefaults = DEFAULTS,
): Design {
  return {
    schemaVersion: 1,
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
    layout: rootCell(),
  };
}

/** The defaults part of a design (to keep a design's settings as the user's defaults). */
export function defaultsOf(d: Design): UserDefaults {
  return {
    bedMargin: d.bedMargin,
    clearance: { ...d.clearance },
    tileGap: d.tileGap,
    wall: d.wall,
    floor: d.floor,
    cornerRadius: d.cornerRadius,
    defaultDividerHeight: d.defaultDividerHeight,
  };
}

export class DesignError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid design: ${problems.join("; ")}`);
    this.name = "DesignError";
  }
}

/** A divider's height: its override, else the default, else full; capped at the outer walls. */
export function dividerHeight(d: Design, override: number | undefined): number {
  const outer = insertSize(d).h;
  return Math.min(override ?? d.defaultDividerHeight ?? outer, outer);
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

  if (d.schemaVersion !== 1) problems.push(`schemaVersion must be 1 (got ${JSON.stringify(d.schemaVersion)})`);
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
  ].every(Boolean);

  if (sizesOk) {
    if (2 * d.bedMargin >= Math.min(d.bed.w, d.bed.d)) {
      problems.push(`bedMargin ${d.bedMargin} mm leaves no usable bed`);
    }
    const size = insertSize(d as Design);
    if (size.w <= 0 || size.d <= 0 || size.h <= 0) {
      problems.push(`clearance leaves no tray (insert would be ${size.w}×${size.d}×${size.h} mm)`);
    } else {
      if (2 * d.wall >= Math.min(size.w, size.d)) problems.push(`wall ${d.wall} mm leaves no room inside the tray`);
      if (d.floor >= size.h) problems.push(`floor ${d.floor} mm is not lower than the tray height ${size.h} mm`);
      if (2 * d.cornerRadius > Math.min(size.w, size.d)) {
        problems.push(`cornerRadius ${d.cornerRadius} mm is more than half the tray's shorter side`);
      }
      if (d.defaultDividerHeight != null && d.defaultDividerHeight <= d.floor) {
        problems.push(`defaultDividerHeight ${d.defaultDividerHeight} mm is not above the floor (${d.floor} mm)`);
      }
      if (!problems.length) {
        const layout = computeLayout(d.layout, innerRegion(d as Design), d.wall);
        problems.push(...layout.problems);
        for (const v of layout.dividers) {
          if (v.height !== undefined && v.height <= d.floor) {
            problems.push(`divider ${v.id} height ${v.height} mm is not above the floor (${d.floor} mm)`);
          }
        }
      }
    }
  }

  if (problems.length) throw new DesignError(problems);
  return d as Design;
}
