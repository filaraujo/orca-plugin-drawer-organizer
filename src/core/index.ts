// Core: pure, deterministic design -> tiles generator. No DOM, no host.
import Module from "manifold-3d/manifold.js";
import { innerRegion, insertSize, validateDesign, type Design } from "./design.js";
import { computeLayout, type Compartment, type DividerBox } from "./layout.js";
import { encodeStl } from "./stl.js";
import { planTiles } from "./tiles.js";

export { DEFAULTS, DesignError, newDesign, validateDesign, type Design } from "./design.js";
export {
  dividerInfo,
  equalParts,
  moveDivider,
  removeDivider,
  splitCell,
  type Axis,
  type Compartment,
  type DividerBox,
  type LayoutNode,
  type Position,
} from "./layout.js";

export interface Tile {
  id: string;
  row: number;
  col: number;
  rotated: boolean;
  footprint: { x: number; y: number; w: number; d: number };
  stl: Uint8Array;
}

export interface Seam {
  dividerId: string | null;
  axis: "x" | "y";
  position: number;
  kind: "divider" | "forced";
  manual: boolean;
}

export interface Warning {
  kind: "tileTooLarge";
  message: string;
  tileId?: string;
}

export interface GenerateResult {
  tiles: Tile[];
  seams: Seam[];
  warnings: Warning[];
  /**
   * Compartments (inner sizes after seams) and dividers in insert
   * coordinates (top view, mm). Dividers carrying a seam have `seam: true`.
   */
  layout: { compartments: Compartment[]; dividers: (DividerBox & { seam: boolean })[] };
}

type Wasm = Awaited<ReturnType<typeof Module>>;
type Deletable = { delete(): void };
let wasm: Wasm | undefined;

/** Segments per full circle for rounded corners. */
const CIRCLE_SEGMENTS = 64;

/**
 * Load the geometry kernel once. In the browser pass the wasm bytes
 * (the plugin page has no URL to fetch them from); Node finds them itself.
 */
export async function initGeometry(wasmBinary?: Uint8Array): Promise<void> {
  if (wasm) return;
  const config = wasmBinary ? ({ wasmBinary } as unknown as Parameters<typeof Module>[0]) : undefined;
  const loaded = await Module(config);
  loaded.setup();
  wasm = loaded;
}

export function generate(input: Design): GenerateResult {
  if (!wasm) throw new Error("initGeometry() must be awaited before generate()");
  const design = validateDesign(input);
  const { CrossSection, Manifold } = wasm;
  // WASM objects are not garbage collected; free every intermediate.
  const owned: Deletable[] = [];
  const own = <T extends Deletable>(o: T) => (owned.push(o), o);

  const roundedRect = (w: number, d: number, r: number, x = 0, y = 0) => {
    if (r <= 0) return own(own(CrossSection.square([w, d])).translate([x, y]));
    const corners = [
      [x + r, y + r],
      [x + w - r, y + r],
      [x + w - r, y + d - r],
      [x + r, y + d - r],
    ].map(([cx, cy]) => own(own(CrossSection.circle(r, CIRCLE_SEGMENTS)).translate([cx, cy])));
    return own(CrossSection.hull(corners));
  };

  try {
    const size = insertSize(design);
    const { wall, floor, cornerRadius } = design;
    const outer = own(roundedRect(size.w, size.d, cornerRadius).extrude(size.h));
    const pocketProfile = roundedRect(size.w - 2 * wall, size.d - 2 * wall, Math.max(cornerRadius - wall, 0), wall, wall);
    // Pocket runs past the top so the boolean never leaves a sliver skin.
    const pocket = own(own(pocketProfile.extrude(size.h - floor + 1)).translate([0, 0, floor]));
    const shell = own(outer.subtract(pocket));
    const { compartments, dividers } = computeLayout(design.layout, innerRegion(design), wall);
    const gap = design.tileGap;
    const usable = { w: design.bed.w - 2 * design.bedMargin, d: design.bed.d - 2 * design.bedMargin };
    const { tiles: planned, cuts } = planTiles(size, dividers, usable, wall, gap);
    const seamIds = new Set(cuts.map((c) => c.dividerId));

    // Dividers stand on the tray bottom (overlapping the floor) at full height.
    // A seam divider becomes two full walls, one per tile, around the gap.
    const cube = (x: number, y: number, w: number, d: number) =>
      own(own(Manifold.cube([w, d, size.h])).translate([x, y, 0]));
    const walls = dividers.flatMap((v) => {
      if (!seamIds.has(v.id)) return [cube(v.x, v.y, v.w, v.d)];
      const c = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
      const near = c - gap / 2 - wall;
      const far = c + gap / 2;
      return v.axis === "x"
        ? [cube(near, v.y, wall, v.d), cube(far, v.y, wall, v.d)]
        : [cube(v.x, near, v.w, wall), cube(v.x, far, v.w, wall)];
    });
    const tray = walls.length ? own(Manifold.union([shell, ...walls])) : shell;

    const tiles: Tile[] = planned.map((t) => {
      const clip = own(own(Manifold.cube([t.w, t.d, size.h + 2])).translate([t.x, t.y, -1]));
      let solid = own(own(tray.intersect(clip)).translate([-t.x, -t.y, 0]));
      // A rotated tile is turned 90° so it drops straight onto the bed.
      if (t.rotated) solid = own(own(solid.rotate([0, 0, 90])).translate([t.d, 0, 0]));
      return {
        id: t.id,
        row: t.row,
        col: t.col,
        rotated: t.rotated,
        footprint: { x: t.x, y: t.y, w: t.w, d: t.d },
        stl: encodeStl(solid.getMesh()),
      };
    });

    const warnings: Warning[] = planned
      .filter((t) => !t.fits)
      .map((t) => ({
        kind: "tileTooLarge",
        tileId: t.id,
        message:
          `Tile ${t.id} is ${t.w.toFixed(1)} × ${t.d.toFixed(1)} mm but the usable bed is ${+usable.w.toFixed(1)} × ${+usable.d.toFixed(1)} mm ` +
          `(bed minus ${design.bedMargin} mm margin per side), and no divider runs across it to split it. ` +
          `Add a divider across it, or use a larger bed or smaller margin.`,
      }));

    const seams: Seam[] = cuts.map((c) => ({ ...c, kind: "divider", manual: false }));
    return {
      tiles,
      seams,
      warnings,
      layout: {
        compartments: compartments.map((c) => shrinkBesideSeams(c, cuts, wall, gap)),
        dividers: dividers.map((v) => ({ ...v, seam: seamIds.has(v.id) })),
      },
    };
  } finally {
    owned.forEach((o) => o.delete());
  }
}

/** A compartment touching a seam loses (wall + gap) / 2 on that side. */
function shrinkBesideSeams(c: Compartment, cuts: { axis: "x" | "y"; position: number }[], wall: number, gap: number) {
  const out = { ...c };
  const loss = (wall + gap) / 2;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  for (const cut of cuts) {
    if (cut.axis === "x") {
      if (near(c.x + c.w, cut.position - wall / 2)) out.w -= loss;
      if (near(c.x, cut.position + wall / 2)) {
        out.x += loss;
        out.w -= loss;
      }
    } else {
      if (near(c.y + c.d, cut.position - wall / 2)) out.d -= loss;
      if (near(c.y, cut.position + wall / 2)) {
        out.y += loss;
        out.d -= loss;
      }
    }
  }
  return out;
}
