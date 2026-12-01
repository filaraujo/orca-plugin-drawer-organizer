// Core: pure, deterministic design -> tiles generator. No DOM, no host.
import Module from "manifold-3d/manifold.js";
import { innerRegion, insertSize, validateDesign, type Design } from "./design.js";
import { computeLayout, type Compartment, type DividerBox } from "./layout.js";
import { encodeStl } from "./stl.js";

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
  kind: string;
  message: string;
}

export interface GenerateResult {
  tiles: Tile[];
  seams: Seam[];
  warnings: Warning[];
  /** Compartments and dividers in tile coordinates (top view, mm). */
  layout: { compartments: Compartment[]; dividers: DividerBox[] };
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
    // Dividers stand on the tray bottom (overlapping the floor) at full height.
    const walls = dividers.map((v) => own(own(Manifold.cube([v.w, v.d, size.h])).translate([v.x, v.y, 0])));
    const tray = walls.length ? own(Manifold.union([shell, ...walls])) : shell;

    const tile: Tile = {
      id: "r1c1",
      row: 1,
      col: 1,
      rotated: false,
      footprint: { x: 0, y: 0, w: size.w, d: size.d },
      stl: encodeStl(tray.getMesh()),
    };
    return { tiles: [tile], seams: [], warnings: [], layout: { compartments, dividers } };
  } finally {
    owned.forEach((o) => o.delete());
  }
}
