// Core: pure, deterministic design -> tiles generator. No DOM, no host.
import Module from "manifold-3d/manifold.js";
import { dividerHeight, dividerNotch, innerRegion, notchesAt, insertSize, seamShare, seamWallThickness, validateDesign, type Design } from "./design.js";
import { computeLayout, isFree, type Compartment, type DividerBox, type EffectiveNotch, type LayoutNode, type Rect } from "./layout.js";
import { notchEdge, notchSpan, placeEdge } from "./notch.js";
export { notchEdge, notchSpan } from "./notch.js";
import { tileSeams, type TileSeam } from "./planner.js";
import { encodeStl } from "./stl.js";
import { cutDividers, planTiles, type Cut, type PlannedTile, type TilePlan } from "./tiles.js";

export {
  DEFAULTS,
  DesignError,
  JUNCTION_STYLES,
  SEAM_WALLS,
  addDividerAtSeam,
  defaultsOf,
  dividerHeight,
  innerRegion,
  insertSize,
  layoutOf,
  newDesign,
  seamShare,
  seamWallThickness,
  setStretchNotch,
  splitAt,
  stretchNotchOn,
  stretchSpan,
  validateDesign,
  type Design,
  type NotchAt,
  type Junction,
  type JunctionStyle,
  type SeamWall,
  type UserDefaults,
} from "./design.js";
export { createHistory, type History } from "./history.js";
export { CURRENT_SCHEMA, loadDefaults, loadDesign, migrateDesign, openDesign, serializeDesign, type Migration, type OpenedDesign } from "./persist.js";
export {
  canRemoveDivider,
  freeFloor,
  freeGaps,
  isFree,
  type FreeBox,
  type FreeGap,
  type FreeRoot,
  type FreeWall,
  cellWalls,
  dividerInfo,
  dividerSlopes,
  dividerRange,
  enableSeam,
  equalParts,
  pieceKeys,
  setPieceKey,
  splitPieceKeys,
  moveDivider,
  removeDivider,
  setDividerHeight,
  setNotch,
  NOTCH_SHAPES,
  setSeam,
  splitCell,
  type Axis,
  type Compartment,
  type ComputedLayout,
  type DividerBox,
  type LayoutNode,
  type EffectiveNotch,
  type NotchOverride,
  type StretchNotch,
  type NotchShape,
  type NotchSize,
  type Position,
  type Rect,
  type SeamMode,
} from "./layout.js";
export {
  crossingsOf,
  findCrossing,
  flipCrossing,
  liftBeside,
  type Crossing,
  type CrossingRef,
  type CrossingState,
  type SeamDividers,
} from "./crossings.js";
export {
  MIN_GAP,
  allRectangular,
  dividerLines,
  joinSeam,
  MIN_PIECE_PART,
  mergeAt,
  pinLayout,
  planPieces,
  separateAt,
  separateLine,
  tileSeams,
  type PieceSide,
  type PlanPiece,
  type TileSeam,
} from "./planner.js";
export {
  fillFreeGap,
  freeGrowOptions,
  growFreePiece,
  isFreeWall,
  joinFreeWall,
  mergePieces,
  pushPieceWall,
  pushPieceWallRange,
  refitDesign,
  refitFree,
  wholeRegion,
  settleLayout,
  toFree,
  type FreeGrowOption,
} from "./free.js";
export { segmentKey, type WallSegment } from "./segments.js";

export interface Tile {
  id: string;
  row: number;
  col: number;
  rotated: boolean;
  footprint: { x: number; y: number; w: number; d: number };
  /** Fits the usable bed (flat or rotated). */
  fits: boolean;
  stl: Uint8Array;
}

export interface Seam {
  dividerId: string | null;
  axis: "x" | "y";
  position: number;
  kind: "divider" | "forced";
  /** The divider's seam was set to "on" by hand. */
  manual: boolean;
  /** Where the seam line starts and ends along the other axis, mm. */
  span: [number, number];
}

export type Warning =
  | { kind: "tileTooLarge"; tileId: string }
  | {
      kind: "oversizeCompartment";
      compartmentId: string;
      axis: "x" | "y";
      /** The (first) forced floor seam's centreline, insert coordinates, mm. */
      forcedSeamPosition: number;
      /** Every forced seam line through this compartment on this axis, ascending. */
      forcedSeamPositions: number[];
    }
  | { kind: "seamNotPossible"; dividerId: string };

export type GeneratedDivider = DividerBox & {
  seam: boolean;
  effectiveHeight: number;
  /** Its own notch, at its middle. */
  effectiveNotch: EffectiveNotch | null;
  /** Every notch cut in it (#306): its own, and those on stretches of it, each centred `along` it. */
  notches: { along: number; notch: EffectiveNotch; on?: string[] }[];
};

export interface GenerateResult {
  tiles: Tile[];
  seams: Seam[];
  warnings: Warning[];
  /**
   * Compartments (inner sizes after seams) and dividers in insert
   * coordinates (top view, mm). Dividers carrying a seam have `seam: true`;
   * `effectiveHeight` is the height the divider is built at (mm, from the tray bottom);
   * `effectiveNotch` its finger notch (mm), null when off.
   */
  layout: { compartments: Compartment[]; dividers: GeneratedDivider[]; gaps: Compartment[] };
}

/**
 * A stage of generate(), as reported to `onPhase`. The last three run once per tile.
 * The divider walls' booleans are counted in "union", and merging the scoop into the
 * tray in the first tile's "clip": building them earlier can change the mesh.
 * The scoop has three: its layer outlines ("scoopLayers"), merging the layers'
 * hollows ("scoopUnion") and carving them from the block ("scoopCarve").
 */
export type Phase = "walls" | "junctions" | "union" | "scoopLayers" | "scoopUnion" | "scoopCarve" | "clip" | "topEdge" | "stl";

export interface GenerateOptions {
  /** Called as each phase ends with its wall time, ms. Off (no timing at all) when omitted. */
  onPhase?: (phase: Phase, ms: number) => void;
}

type Wasm = Awaited<ReturnType<typeof Module>>;
type Deletable = { delete(): void };
let wasm: Wasm | undefined;

/** Segments per full circle for rounded corners. */
const CIRCLE_SEGMENTS = 64;
/** Target height of one layer of a scoop or top edge finish, mm (about a print layer). */
const LAYER = 0.2;
/** Most layers in one finish, whatever its size. */
const MAX_LAYERS = 40;
/** Slices are taken this far off a face height so they never fall on the face, mm. */
const SLICE_OFF = 0.01;
/** Thinnest band a finish layer adds or removes, mm. */
const MIN_BAND = 0.01;
/** Scoop layers whose reach differs by less than this share one hollow, mm: no printer shows the step. */
const SCOOP_TOL = 0.1;
/** How far a top edge cut reaches past the faces it finishes, mm. */
const EDGE_OVERSHOOT = 0.05;

/**
 * Load the geometry kernel once. In the browser pass the wasm bytes
 * (the plugin page has no URL to fetch them from); Node finds them itself.
 */
/**
 * The dividers a tile seam runs along in a design's tile plan, as generate()
 * plans it: crossings on them only join (crossingsOf's `seams`).
 */
export function tileSeamDividers(design: Design): Set<string> {
  const laid = computeLayout(design.layout, innerRegion(design), design.wall);
  if (laid.problems.length) return new Set();
  const usable = { w: design.bed.w - 2 * design.bedMargin, d: design.bed.d - 2 * design.bedMargin };
  const compartments = laid.compartments.filter((c) => !c.empty);
  const { cuts } = planLayoutTiles(design, { ...laid, compartments }, usable, design.wall, design.tileGap);
  return throughSeams(laid.dividers, cuts);
}

/**
 * The auto seams a design's tile plan cuts, as `tileSeams` finds them on generate()'s dividers,
 * without building anything: what Separate keeps where its neighbours part (#227).
 */
export function planTileSeams(input: Design): TileSeam[] {
  const { laid, dividers, seamIds } = plannedLayout(onGrid(input));
  if (laid.problems.length) return [];
  return tileSeams(dividers.map((v) => ({ ...v, seam: seamIds.has(v.id) })));
}

/** A design with its sizes on the generator's grid, so a face worked out from the wall (a centre less half a wall) lands where the laid-out rects put it. */
function onGrid(input: Design): Design {
  const valid = validateDesign(input);
  return {
    ...valid,
    drawer: { w: snap(valid.drawer.w), d: snap(valid.drawer.d), h: snap(valid.drawer.h) },
    clearance: { x: snap(valid.clearance.x), y: snap(valid.clearance.y), z: snap(valid.clearance.z) },
    wall: snap(valid.wall),
    floor: snap(valid.floor),
    tileGap: snap(valid.tileGap),
  };
}

/**
 * A design's layout laid out on the grid and its tile plan: what generate() builds, and which
 * dividers (`seamIds`) a seam runs along. Gaps (#202): nothing
 * is built in them, so no tile of them is printed and none needs to fit.
 */
function plannedLayout(design: Design) {
  const laid = computeLayout(design.layout, innerRegion(design), design.wall);
  const compartments = laid.compartments.map(snapRect);
  const dividers = laid.dividers.map(snapRect);
  const usable = { w: design.bed.w - 2 * design.bedMargin, d: design.bed.d - 2 * design.bedMargin };
  const gaps = compartments.filter((c) => c.empty);
  const filled = compartments.filter((c) => !c.empty);
  const plan = planLayoutTiles(design, { dividers, compartments: filled }, usable, design.wall, design.tileGap);
  const seamIds = new Set(plan.cuts.flatMap(cutDividers));
  return { laid, compartments, dividers, gaps, filled, usable, plan, seamIds };
}

/**
 * What generate() reports, from a design's planned layout, all but the meshes: the tiles it
 * builds (`planned`; none in a gap, #202) and its seams, warnings and layout as built.
 */
function planReport(design: Design, { laid, dividers, gaps, filled, usable, plan, seamIds }: ReturnType<typeof plannedLayout>) {
  const placed = notchesAt(design, laid);
  const { wall } = design;
  const { tiles: allPlanned, cuts, unmet } = plan;
  const planned = gaps.length ? allPlanned.filter((t) => filled.some((c) => floorOverlaps(c, t))) : allPlanned;
  const warnings: Warning[] = [];
  // One warning per compartment and axis, listing its forced lines (a line
  // split into segments by other seams counts once).
  const forced = new Map<string, { compartmentId: string; axis: "x" | "y"; positions: Set<number> }>();
  // A line through several oversized compartments' floors (one seam across a
  // row of them) counts for each of them, not only the one it was planned for
  // (#117). A small compartment it also crosses isn't larger than the bed.
  const crossed = (cut: Cut) =>
    filled.filter((c) => {
      const [a0, a1, b0, b1] = cut.axis === "x" ? [c.x, c.x + c.w, c.y, c.y + c.d] : [c.y, c.y + c.d, c.x, c.x + c.w];
      const big = a1 - a0 + 2 * wall > (cut.axis === "x" ? usable.w : usable.d);
      return big && cut.position > a0 + 1e-6 && cut.position < a1 - 1e-6 && Math.min(b1, cut.span[1]) - Math.max(b0, cut.span[0]) > 1e-6;
    });
  for (const c of cuts) {
    if (c.kind !== "forced" || !c.compartmentId) continue;
    const ids = new Set([c.compartmentId, ...crossed(c).map((x) => x.id)]);
    for (const compartmentId of ids) {
      const key = `${compartmentId}:${c.axis}`;
      const entry = forced.get(key) ?? { compartmentId, axis: c.axis, positions: new Set() };
      entry.positions.add(c.position);
      forced.set(key, entry);
    }
  }
  for (const { compartmentId, axis, positions } of forced.values()) {
    const all = [...positions].sort((a, b) => a - b);
    warnings.push({
      kind: "oversizeCompartment",
      compartmentId,
      axis,
      forcedSeamPosition: all[0],
      forcedSeamPositions: all,
    });
  }
  for (const id of unmet) {
    warnings.push({ kind: "seamNotPossible", dividerId: id });
  }
  for (const t of planned) {
    if (t.fits) continue;
    warnings.push({ kind: "tileTooLarge", tileId: t.id });
  }

  const dividerCuts = cuts.filter((c) => c.kind === "divider");
  const seams: Seam[] = cuts.map(({ dividerId, axis, position, kind, manual, span }) => ({
    dividerId,
    axis,
    position,
    kind,
    manual,
    span,
  }));
  const report = {
    seams: tidy(seams),
    warnings: tidy(warnings),
    layout: tidy({
      // Forced seams cut only the floor; no wall is added beside them.
      compartments: filled.map((c) => shrinkBesideSeams(c, dividerCuts, wall, seamShare(design))),
      gaps: gaps.map(({ empty: _e, ...c }) => c),
      dividers: dividers.map((v): GeneratedDivider => {
        const h = dividerHeight(design, v.height);
        const notches = (placed.get(v.id) ?? []).map(({ along, notch, on }) => ({ along, notch: dividerNotch(design, h, notch)!, ...(on && { on }) }));
        return { ...v, seam: seamIds.has(v.id), effectiveHeight: h, effectiveNotch: dividerNotch(design, h, v.notch), notches };
      }),
    }),
  };
  return { planned, report };
}

/** A planned tile as generate() reports it, with its mesh. */
const builtTile = (t: PlannedTile, stl: Uint8Array): Tile => ({
  id: t.id,
  row: t.row,
  col: t.col,
  rotated: t.rotated,
  footprint: tidy({ x: t.x, y: t.y, w: t.w, d: t.d }),
  fits: t.fits,
  stl,
});

/**
 * generate() without the geometry (#271): the same tiles (ids, footprints, fit), seams, warnings
 * and layout, each tile's `stl` empty. Refuses what generate() refuses (a DesignError). Needs no
 * initGeometry(). For what doesn't show the model: the plan's frames mid-drag.
 */
export function planDesign(input: Design): GenerateResult {
  const design = onGrid(input);
  const { planned, report } = planReport(design, plannedLayout(design));
  return { ...report, tiles: planned.map((t) => builtTile(t, new Uint8Array(0))) };
}

/**
 * The tile plan of a design's layout. A tree: one plan over the insert. Free pieces (schema v3,
 * #214): each piece planned on its own, as an insert of its own (no cut can run across a
 * pinwheel), its tiles losing half a tile gap on every side that isn't the drawer's; every wall
 * between pieces, or beside a gap, is a seam, built as two walls round the tile gap. Tiles take
 * `r<row>c<col>` ids on the grid of all their corners, as a tree's do.
 */
function planLayoutTiles(
  design: Design,
  layout: { dividers: DividerBox[]; compartments: Compartment[] },
  usable: { w: number; d: number },
  wall: number,
  gap: number,
): TilePlan {
  const size = insertSize(design);
  const root = design.layout;
  if (!isFree(root)) return planTiles(size, layout, usable, wall, gap);
  const region = innerRegion(design);
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const out: TilePlan = { tiles: [], cuts: [], unmet: [] };
  const own = new Set<string>();
  root.free.forEach((b, k) => {
    const child = root.children[k];
    const cells = new Set(subtreeCells(child));
    const divs = new Set(subtreeDividers(child));
    divs.forEach((id) => own.add(id));
    const lo = { x: near(b.x0, region.x) ? 0 : b.x0, y: near(b.y0, region.y) ? 0 : b.y0 };
    const hi = { x: near(b.x1, region.x + region.w) ? size.w : b.x1, y: near(b.y1, region.y + region.d) ? size.d : b.y1 };
    const sh = <R extends Rect>(r: R): R => ({ ...r, x: r.x - lo.x, y: r.y - lo.y });
    const dividers = layout.dividers.filter((v) => divs.has(v.id)).map(sh);
    const compartments = layout.compartments.filter((c) => cells.has(c.id)).map(sh);
    if (!compartments.length) return;
    const [w, d] = [hi.x - lo.x, hi.y - lo.y];
    const plan = planTiles({ w, d }, { dividers, compartments }, usable, wall, gap);
    for (const t of plan.tiles) {
      let [x0, y0, x1, y1] = [t.x, t.y, t.x + t.w, t.y + t.d];
      if (lo.x > 0 && near(x0, 0)) x0 += gap / 2;
      if (lo.y > 0 && near(y0, 0)) y0 += gap / 2;
      if (hi.x < size.w && near(x1, w)) x1 -= gap / 2;
      if (hi.y < size.d && near(y1, d)) y1 -= gap / 2;
      out.tiles.push({ ...t, x: x0 + lo.x, y: y0 + lo.y, w: x1 - x0, d: y1 - y0 });
    }
    for (const c of plan.cuts) {
      const [along, at] = c.axis === "x" ? [lo.y, lo.x] : [lo.x, lo.y];
      out.cuts.push({ ...c, position: c.position + at, span: [c.span[0] + along, c.span[1] + along] });
    }
    out.unmet.push(...plan.unmet);
  });
  // Row and column on the grid of every tile's corner: the same ids a tree's plan gives.
  const grid = (vs: number[]) => [...new Set(vs.map((v) => Math.round(v * 1e3) / 1e3))].sort((a, b) => a - b);
  const xs = grid(out.tiles.map((t) => t.x));
  const ys = grid(out.tiles.map((t) => t.y));
  out.tiles = out.tiles.map((t) => {
    const row = ys.indexOf(Math.round(t.y * 1e3) / 1e3) + 1;
    const col = xs.indexOf(Math.round(t.x * 1e3) / 1e3) + 1;
    return { ...t, id: `r${row}c${col}`, row, col };
  });
  // The walls between pieces, and beside gaps: seams, each two walls round the tile gap.
  for (const v of layout.dividers) {
    if (own.has(v.id)) continue;
    const position = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
    const span: [number, number] = v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
    out.cuts.push({ dividerId: v.id, axis: v.axis, position, span, kind: "divider", manual: true });
  }
  return out;
}

const subtreeCells = (n: LayoutNode): string[] => (n.kind === "cell" ? [n.id] : n.children.flatMap(subtreeCells));
const subtreeDividers = (n: LayoutNode): string[] => (n.kind === "cell" ? [] : [...n.dividers.map((v) => v.id), ...n.children.flatMap(subtreeDividers)]);


/**
 * The dividers a tile seam runs along, as crossings take it.
 */
function throughSeams(dividers: readonly DividerBox[], cuts: readonly Cut[]): Set<string> {
  return new Set(dividers.filter((v) => cuts.some((k) => cutDividers(k).includes(v.id))).map((v) => v.id));
}

export async function initGeometry(wasmBinary?: Uint8Array): Promise<void> {
  if (wasm) return;
  const config = wasmBinary ? ({ wasmBinary } as unknown as Parameters<typeof Module>[0]) : undefined;
  const loaded = await Module(config);
  loaded.setup();
  wasm = loaded;
}

/**
 * The generator builds on a 2^-20 mm grid. Walls that meet are worked out along
 * different paths (x + w of one, x of the next) and can land 1e-13 apart; faces that
 * close never fuse and leave the mesh open. On the grid they are equal, and sums,
 * differences and halves of grid values (under 4 m) stay exact. Fine enough to
 * print, coarse enough to take up the drift of a layout worked out with a wall on it.
 */
const GRID = 2 ** 20;
const snap = (v: number) => Math.round(v * GRID) / GRID;
/** What the generator reports: a grid value within reach of a round 10 µm is that. */
const tidy = <T>(o: T): T => {
  if (typeof o === "number") {
    const t = Math.round(o * 1e5) / 1e5;
    return (Math.abs(t - o) < 2 / GRID ? t : o) as T;
  }
  if (Array.isArray(o)) return o.map(tidy) as T;
  if (o && typeof o === "object" && Object.getPrototypeOf(o) === Object.prototype) {
    return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, tidy(v)])) as T;
  }
  return o;
};
/** Two boxes share more than a face. */
const overlaps = (a: { min: number[]; max: number[] }, b: { min: number[]; max: number[] }) =>
  [0, 1, 2].every((i) => Math.min(a.max[i], b.max[i]) - Math.max(a.min[i], b.min[i]) > 1e-6);
function snapRect<T extends Rect>(r: T): T {
  const [x, y] = [snap(r.x), snap(r.y)];
  return { ...r, x, y, w: snap(r.x + r.w) - x, d: snap(r.y + r.d) - y };
}

export function generate(input: Design, { onPhase }: GenerateOptions = {}): GenerateResult {
  if (!wasm) throw new Error("initGeometry() must be awaited before generate()");
  let mark = onPhase ? performance.now() : 0;
  /**
   * Ends a phase: reports the time since the last one ended. Booleans run lazily,
   * so the phase's solids are built here first, or their cost lands in a later phase.
   */
  const lap = (phase: Phase, ...solids: { status(): unknown }[]) => {
    if (!onPhase) return;
    for (const s of solids) s.status();
    const now = performance.now();
    onPhase(phase, now - mark);
    mark = now;
  };
  const design = onGrid(input);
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

  /**
   * A U-shaped notch cutter for a divider `h` tall: `width` wide, `depth` down
   * from its top (bottom corners rounded with radius min(width/2, depth)),
   * centred at `along` on the divider and reaching `half` either side of its
   * centreline `across`. Runs 1 mm past the top so no skin is left. An end
   * landing right on one of `joints` (where a wall standing against the divider
   * starts or ends) is drawn in MIN_BAND: the notch's end face would lie on
   * that wall's face, and the finish in the corner there can leave the tile open.
   */
  const notchCutter = (width: number, depth: number, h: number, along: number, across: number, half: number, axis: "x" | "y", joints: number[]) => {
    for (const j of joints) {
      if (Math.abs(Math.abs(j - along) - width / 2) < MIN_BAND) width = 2 * (Math.abs(j - along) - MIN_BAND);
    }
    const r = Math.min(width / 2, depth);
    const z0 = h - depth;
    // Turned half a segment so the round has an edge at its bottom, not a vertex: a vertex
    // there sits exactly on any face through the notch's middle (a wall meeting the
    // divider there) and can leave the mesh open where a junction finish meets that face.
    const corner = (u: number) => own(own(own(CrossSection.circle(r, CIRCLE_SEGMENTS)).rotate(180 / CIRCLE_SEGMENTS)).translate([u, z0 + r]));
    const top = own(own(CrossSection.square([width, h + 1 - z0 - r])).translate([along - width / 2, z0 + r]));
    const profile = own(CrossSection.hull([corner(along - width / 2 + r), corner(along + width / 2 - r), top]));
    // Profile (u, z) extruded along e, then turned so e runs across the divider:
    // rotating 90° about X takes (u, z, e) to (u, -e, z).
    const prism = own(own(own(profile.extrude(2 * half)).rotate([90, 0, 0])).translate([0, across + half, 0]));
    // A divider on axis "x" runs along Y: swap X and Y.
    return axis === "y" ? prism : own(prism.mirror([1, -1, 0]));
  };

  /**
   * A notch cutter of any shape, as notchCutter: the side view `edge` (notchEdge: along the
   * divider, depth below the top `h`) closed over the top, extruded `half` either side of the
   * divider's centreline `across`. Its ends start a hair deep, so none of it lies on the top;
   * it runs 1 mm past the top so no skin is left.
   */
  const shapedCutter = (edge: [number, number][], h: number, across: number, half: number, axis: "x" | "y") => {
    const top = h + 1;
    const [u0] = edge[0];
    const [u1] = edge[edge.length - 1];
    const ring = [...edge.map(([u, d]): [number, number] => [u, h - d]), [u1, top] as [number, number], [u0, top] as [number, number]];
    const profile = own(new CrossSection([ring]));
    const prism = own(own(own(profile.extrude(2 * half)).rotate([90, 0, 0])).translate([0, across + half, 0]));
    return axis === "y" ? prism : own(prism.mirror([1, -1, 0]));
  };

  try {
    const size = insertSize(design);
    const { wall, floor, cornerRadius } = design;
    const outer = own(roundedRect(size.w, size.d, cornerRadius).extrude(size.h));
    const pocketProfile = roundedRect(size.w - 2 * wall, size.d - 2 * wall, Math.max(cornerRadius - wall, 0), wall, wall);
    // Pocket runs past the top so the boolean never leaves a sliver skin.
    const pocket = own(own(pocketProfile.extrude(size.h - floor + 1)).translate([0, 0, floor]));
    const shell = own(outer.subtract(pocket));
    const layoutPlan = plannedLayout(design);
    const { compartments, dividers, plan } = layoutPlan;
    const { planned, report: reported } = planReport(design, layoutPlan);
    const gap = design.tileGap;
    /** Each tile's wall at a seam. */
    const sw = seamWallThickness(design);
    const { cuts } = plan;

    // Dividers stand in the floor at full height: they start halfway down it, so
    // no divider's bottom lies on the tray's (coplanar bottoms leave near-duplicate
    // vertices in the tray's bottom face).
    // Where a seam runs along a divider (a cross seam may leave part of it
    // uncut), it becomes two walls, one per tile, around the gap: each a full wall, or half of one (`seamWall`).
    type Cutter = Deletable & Parameters<typeof shell.subtract>[0] & { boundingBox(): { min: number[]; max: number[] } };
    /** Where the walls within `half` of `across` start and end along a divider on `axis`. */
    const joints = (axis: "x" | "y", across: number, half: number) =>
      dividers.flatMap((r) => {
        const [a0, a1, b0, b1] = axis === "x" ? [r.x, r.x + r.w, r.y, r.y + r.d] : [r.y, r.y + r.d, r.x, r.x + r.w];
        return a1 < across - half - 1e-6 || a0 > across + half + 1e-6 ? [] : [b0, b1];
      });
    /**
     * The stretches of a wall run [from, to] that a seam doubles, in order, from
     * the cut spans along it. A stretch ending inside the run ends on a crossing
     * seam's line, and its end stands in the gap between the two tiles' clips. At
     * (near) gap 0 the clips lie on that end face and a tile comes out with a sheet
     * left on it, so there the doubled walls stop MIN_BAND short of the near tile's
     * edge, and spans that a cross seam split (one ending as the next begins) are
     * joined first: walls ending face to face on its line leave the same faces.
     */
    const pull = gap < 2 * MIN_BAND ? gap / 2 + MIN_BAND : 0;
    const doubled = (spans: (readonly [number, number])[], from: number, to: number) => {
      const merged: [number, number][] = [];
      for (const [a, b] of [...spans].filter(([a, b]) => b > a).sort((p, q) => p[0] - q[0])) {
        const last = merged[merged.length - 1];
        if (last && pull > 0 && a <= last[1] + 1e-6) last[1] = Math.max(last[1], b);
        else merged.push([a, b]);
      }
      return merged
        .map(([a, b]) => [a > from + 1e-6 ? a + pull : a, b < to - 1e-6 ? b - pull : b] as const)
        .filter(([a, b]) => b > a);
    };
    /**
     * The finger notch cutters, by the divider whose pieces (and the junction finishes in whose
     * faces) they cut. A notch is cut from its own divider's pieces only, so it never touches
     * the outer walls or a divider that butts against this one (keeping it off a T is #302).
     */
    const cutters = new Map<string, Cutter[]>();
    const addCutter = (id: string, c: Cutter) => cutters.set(id, [...(cutters.get(id) ?? []), c]);
    // Each divider's own notch at its middle, and each stretch notch at its stretch's middle (#306).
    const notched = notchesAt(design, layoutPlan.laid);
    /** Along each notched divider, the stretches its notches' top edge finish can reach. */
    const notchReach = new Map<string, (readonly [number, number, number])[]>();
    for (const v of dividers) {
      const list = notched.get(v.id);
      if (!list) continue;
      const h = dividerHeight(design, v.height);
      const c = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
      const half = wall + gap / 2 + 1;
      const ends = joints(v.axis, c, half);
      for (const at of list) {
        const notch = dividerNotch(design, h, at.notch)!;
        const spread = notchSpan(notch) / 2 + design.topEdge.size + 1;
        const below = h - notch.depth - design.topEdge.size - 1;
        notchReach.set(v.id, [...(notchReach.get(v.id) ?? []), [at.along - spread, at.along + spread, below]]);
        if (notch.shape === "u" && notch.lip === 0) {
          addCutter(v.id, notchCutter(notch.width, notch.depth, h, at.along, c, half, v.axis, ends));
          continue;
        }
        const edge = placeEdge(notchEdge(notch.shape, notch.width, notch.depth, notch.lip), at.along, ends, MIN_BAND);
        if (edge.length >= 2) addCutter(v.id, shapedCutter(edge, h, c, half, v.axis));
      }
    }
    /**
     * The faces of notched dividers that face a compartment, each with the stretch along it a
     * notch's edges lie on: `at` across, `out` the side open air lies on. The faces a seam
     * puts back to back, across its gap, are left out: they face the other tile.
     */
    const notchFaces: { axis: "x" | "y"; at: number; out: 1 | -1; from: number; to: number; below: number; thick: number }[] = [];
    const walls = dividers.flatMap((v) => {
      const h = dividerHeight(design, v.height);
      const cube = (x: number, y: number, w: number, d: number) =>
        own(own(Manifold.cube([w, d, h - floor / 2])).translate([x, y, floor / 2]));
      const [s0, s1] = v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      const c = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
      // An end at a straight stretch of outer wall runs half a wall into it: a face only
      // touching the wall's can survive the union as a zero-thickness seam, opening the
      // mesh. In a rounded corner the wall is thicker and already holds the end; there
      // the pieces are trimmed to the outline instead, or they would poke through it.
      const [along, across] = v.axis === "x" ? [size.d, size.w] : [size.w, size.d];
      const reach = gap / 2 + sw;
      const straight = c - reach >= cornerRadius && c + reach <= across - cornerRadius;
      const runFrom = straight && near(s0, wall) ? s0 - wall / 2 : s0;
      const runTo = straight && near(s1, along - wall) ? s1 + wall / 2 : s1;
      const cutSpans = doubled(
        cuts.filter((k) => cutDividers(k).includes(v.id)).map((k) => [Math.max(runFrom, k.span[0]), Math.min(runTo, k.span[1])] as const),
        runFrom,
        runTo,
      );
      // A wall piece along the divider from `a` to `b`, `at` across, `t` thick.
      const piece = (a: number, b: number, at: number, t: number) => {
        const p = v.axis === "x" ? cube(at, a, t, b - a) : cube(a, at, b - a, t);
        return straight ? p : own(p.intersect(outer));
      };
      const out = [];
      // Notches close together share one stretch, so no two cuts overlap.
      const reaches: [number, number, number][] = [];
      for (const [lo, hi, below] of [...(notchReach.get(v.id) ?? [])].sort((p, q) => p[0] - q[0])) {
        const last = reaches[reaches.length - 1];
        if (last && lo <= last[1]) [last[1], last[2]] = [Math.max(last[1], hi), Math.min(last[2], below)];
        else reaches.push([lo, hi, below]);
      }
      /** A stretch from `a` to `b` whose faces stand `t` either side of the centreline, a wall `thick` thick behind each. */
      const faces = (a: number, b: number, t: number, thick: number) => {
        for (const [lo, hi, below] of reaches) {
          const [from, to] = [Math.max(a, lo), Math.min(b, hi)];
          if (to <= from) continue;
          notchFaces.push({ axis: v.axis, at: c - t, out: -1, from, to, below, thick }, { axis: v.axis, at: c + t, out: 1, from, to, below, thick });
        }
      };
      let from = runFrom;
      for (const [a, b] of cutSpans) {
        if (a > from) {
          out.push(piece(from, a, c - wall / 2, wall));
          faces(from, a, wall / 2, wall);
        }
        out.push(piece(a, b, c - gap / 2 - sw, sw), piece(a, b, c + gap / 2, sw));
        faces(a, b, gap / 2 + sw, sw);
        from = Math.max(from, b);
      }
      if (from < runTo) {
        out.push(piece(from, runTo, c - wall / 2, wall));
        faces(from, runTo, wall / 2, wall);
      }
      return out.map((p) => (cutters.get(v.id) ?? []).reduce((q, k) => own(q.subtract(k)), p));
    });
    lap("walls");
    const finishes = junctionCorners(design, compartments, dividers, cuts).map(({ x, y, sx, sy, h, size: r, dividerIds }) => {
      // Local corner: the compartment is a, b > 0. The finish touches both faces exactly;
      // overlapping them leaves slivers where tops meet.
      // Its edge runs from (r, 0) to (0, r): straight for a chamfer, a concave quarter
      // circle about (r, r) for a round. The ends are set exactly on the faces.
      const steps = design.junction.style === "chamfer" ? 1 : CIRCLE_SEGMENTS / 4;
      const edge = Array.from({ length: steps + 1 }, (_, i): [number, number] => {
        const t = (-Math.PI / 2) * (1 + i / steps);
        return [r + r * Math.cos(t), r + r * Math.sin(t)];
      });
      edge[0] = [r, 0];
      edge[steps] = [0, r];
      let profile = own(new CrossSection([[[0, 0], ...edge]]));
      if (sx < 0) profile = own(profile.mirror([1, 0]));
      if (sy < 0) profile = own(profile.mirror([0, 1]));
      // Starts inside the floor so it joins it without a coplanar bottom.
      let finish = own(own(own(profile.translate([x, y])).extrude(h - floor / 2)).translate([0, 0, floor / 2]));
      // A finger notch in either face cuts the finish too, unless it only touches it (a
      // notch that starts where the finish ends): that cut leaves an edge the union can't close.
      for (const id of dividerIds) {
        for (const cutter of cutters.get(id) ?? []) {
          if (overlaps(finish.boundingBox(), cutter.boundingBox())) finish = own(finish.subtract(cutter));
        }
      }
      return finish;
    });
    lap("junctions", ...finishes);
    let tray = walls.length ? own(Manifold.union([shell, ...walls, ...finishes])) : shell;
    lap("union", tray);

    // Scoop: a cove where the floor meets every wall, divider and junction finish,
    // built from the free floor outline (so it follows whatever stands on the floor)
    // in thin layers: one solid block over the free floor, less a stack of hollows,
    // each the floor outline drawn in by the cove's reach at that height. (Carving a
    // block is many times faster than merging stacked bands, whose sides all coincide.)
    // Near the top the reach barely changes, so layers within SCOOP_TOL of each other
    // share a hollow: fewer, and every step of the scoop costs per hollow.
    if (design.scoop > 0) {
      const r = design.scoop;
      const standing = own(tray.slice(floor + SLICE_OFF));
      const free = own(pocketProfile.subtract(standing));
      const n = layerCount(r, LAYER);
      const z = (i: number) => floor + (r * i) / n;
      // A band thinner than MIN_BAND is a sliver no printer shows; it only breaks the
      // mesh. The reach shrinks with height, so the layers kept are the lowest ones.
      const reaches = Array.from({ length: n }, (_, i) => arcInset(r, (r * i) / n, (r * (i + 1)) / n)).filter((v) => v >= MIN_BAND);
      const m = reaches.length;
      if (m) {
        const groups = scoopGroups(reaches, SCOOP_TOL);
        // Reaches a quarter of a seam's wall into the walls so no face lies on theirs (and
        // none meets the one reaching in from a seam's gap), and starts inside the floor so
        // it joins it without a coplanar bottom.
        const block = own(own(own(free.offset(sw / 4, "Miter")).extrude(z(m) - floor / 2)).translate([0, 0, floor / 2]));
        const hollows = groups.map(([from, to], g) => {
          // The group's reach is the average over all its layers.
          const reach = arcInset(r, (r * from) / n, (r * to) / n);
          const kept = own(own(free.offset(-reach, "Round", 2, CIRCLE_SEGMENTS)).simplify(MIN_BAND / 10));
          // The lowest runs down through the block; each overlaps the next by half a layer.
          const z0 = g === 0 ? 0 : z(from);
          const z1 = g === groups.length - 1 ? z(m) + 1 : z(to) + r / n / 2;
          return own(own(kept.extrude(z1 - z0)).translate([0, 0, z0]));
        });
        lap("scoopLayers", ...hollows);
        const hollow = own(Manifold.union(hollows));
        lap("scoopUnion", hollow);
        const cove = own(block.subtract(hollow));
        lap("scoopCarve", cove);
        tray = own(Manifold.union([tray, cove]));
      }
    }

    // Top edges: for each top height (the rim, each divider height), whatever ends
    // there loses a thin band along every edge that faces open air, layer by layer
    // down to the finish's size. Taller material it meets (a divider meeting the
    // outer wall) is left alone, so only exposed edges are finished. Worked out once
    // on the whole tray with the tile gaps closed, so walls back to back at a seam,
    // and the ends of walls a seam cuts across, meet square on top as one wall (#304).
    const top = design.topEdge;
    const heights = [...new Set([size.h, ...dividers.map((v) => dividerHeight(design, v.height))].map((z) => +z.toFixed(6)))];
    /** Closes the tile gaps in a slice: wider than any of them, far narrower than a gap between pieces. */
    const bridge = gap / 2 + MIN_BAND;
    const closed = (s: ReturnType<typeof tray.slice>) => own(own(s.offset(bridge, "Miter")).offset(-bridge, "Miter"));
    const topCut = (() => {
      if (top.style === "none" || top.size <= 0) return undefined;
      const r = top.size;
      const n = layerCount(r, LAYER);
      // The inset shrinks with depth, so the layers kept are the top ones.
      const insets = Array.from({ length: n }, (_, i) => {
        const [a, b] = [(r * i) / n, (r * (i + 1)) / n];
        return top.style === "chamfer" ? r - (a + b) / 2 : arcInset(r, a, b);
      }).filter((v) => v >= MIN_BAND);
      const m = insets.length;
      if (!m) return undefined;
      /**
       * The cut finishing every edge of `solid` facing open air at the height H that ends there,
       * within `window` when given, reaching at most `deepest` below H.
       */
      const edgeCut = (solid: typeof tray, H: number, window?: ReturnType<typeof tray.slice>, deepest = r) => {
        // Within a window only what lies near it counts: the slices are clipped well clear of
        // it (further than any inset), so the layers work on a little of the section, not all.
        const near = window && own(window.offset(r + 1, "Miter"));
        const slice = (z: number) => {
          const s = own(solid.slice(z));
          return closed(near ? own(own(s.intersect(near)).simplify(MIN_BAND / 2)) : s);
        };
        const at = slice(H - SLICE_OFF);
        const above = slice(H + SLICE_OFF);
        // Reaches a little past the faces into open air, and stops a little short of
        // taller material, so no face of the cut lies on a face of the tray. Where a wall
        // runs on past H the two slices should match, but float noise (worst with a scoop,
        // whose cove adds vertices to the walls) leaves slivers between them; a sliver cut
        // pinches the wall open. Taller reaches a hair further, so none are left.
        const taller = own(above.offset(EDGE_OVERSHOOT + MIN_BAND / 10, "Miter"));
        let reach = own(own(at.offset(EDGE_OVERSHOOT, "Miter")).subtract(taller));
        if (window) reach = own(reach.intersect(window));
        // Nothing ends at H here: an empty block is an invalid solid, and
        // subtracting it empties the whole tile.
        if (reach.isEmpty()) return [];
        // One block over the edges, less what each layer keeps (as with the scoop,
        // carving is far faster than merging stacked bands). Deeper layers keep more,
        // so each kept layer runs down through the block from its own top; the top
        // one runs up past it.
        const z = (i: number) => H - (r * i) / n;
        const layers = insets.filter((_, i) => (r * i) / n < deepest - MIN_BAND);
        const bottom = Math.max(z(layers.length), H - deepest);
        const block = own(own(reach.extrude(H + 1 - bottom)).translate([0, 0, bottom]));
        const keeps = layers.map((inset, i) => {
          const kept = own(own(at.offset(-inset, "Round", 2, CIRCLE_SEGMENTS)).simplify(MIN_BAND / 10));
          const z1 = i === 0 ? H + 2 : z(i);
          return own(own(kept.extrude(z1 - bottom + 1)).translate([0, 0, bottom - 1]));
        });
        return [own(block.subtract(own(Manifold.union(keeps))))];
      };
      // A finger notch's edges on a divider's face are finished the same way, in a frame
      // turned so the face is a top: its z the distance out of the face, (x, y) the face's
      // plane. There, as on top, whatever stands against the face (a wall butting it in a
      // T, a junction finish, the scoop) is taller material and keeps its edge square.
      // A finish as big as half the wall would meet the other face's at the middle, face to
      // face; each stops short of it.
      // The tray turned each way a face can look, once each: turning it is a copy of its mesh.
      const frames = new Map<string, typeof tray>();
      const framed = (axis: "x" | "y", out: number) => {
        const key = axis + out;
        let local = frames.get(key);
        if (!local) {
          // Axis "x" (a face x = at): local (−z, y, x). Axis "y" (y = at): local (x, −z, y).
          const turned = own(tray.rotate(axis === "x" ? [0, -90, 0] : [90, 0, 0]));
          local = out > 0 ? turned : own(turned.mirror([0, 0, 1]));
          frames.set(key, local);
        }
        return local;
      };
      const notchCuts = notchFaces.flatMap(({ axis, at, out, from, to, below, thick }) => {
        const back: [number, number, number] = axis === "x" ? [0, 90, 0] : [-90, 0, 0];
        const local = framed(axis, out);
        // The stretch along the face the notch's edges lie on, from below its bottom to past the top.
        const [u, z] = [to - from, size.h + 2 - below];
        const window = own(own(CrossSection.square(axis === "x" ? [z, u] : [u, z])).translate(axis === "x" ? [-size.h - 2, from] : [from, -size.h - 2]));
        return edgeCut(local, out * at, window, thick / 2 - MIN_BAND).map((c) => {
          const flipped = out > 0 ? c : own(c.mirror([0, 0, 1]));
          return own(flipped.rotate(back));
        });
      });
      const cuts = [...heights.flatMap((H) => edgeCut(tray, H)), ...notchCuts];
      return cuts.length ? own(Manifold.union(cuts)) : undefined;
    })();
    // Cut from each tile after its clip, so no clip runs through a finish. The cut leaves
    // edges a float apart where its layers meet the tray; collapse them.
    const finishTop = (solid: typeof tray) =>
      topCut && overlaps(solid.boundingBox(), topCut.boundingBox()) ? own(own(solid.subtract(topCut)).simplify(MIN_BAND / 100)) : solid;

    const meshes = planned.map((t) => {
      const clip = own(own(Manifold.cube([t.w, t.d, size.h + 2])).translate([t.x, t.y, -1]));
      const clipped = own(tray.intersect(clip));
      lap("clip", clipped);
      let solid = own(finishTop(clipped).translate([-t.x, -t.y, 0]));
      // A rotated tile is turned 90° so it drops straight onto the bed.
      if (t.rotated) solid = own(own(solid.rotate([0, 0, 90])).translate([t.d, 0, 0]));
      lap("topEdge", solid);
      const stl = encodeStl(solid.getMesh());
      lap("stl");
      return stl;
    });
    return { ...reported, tiles: planned.map((t, i) => builtTile(t, meshes[i])) };
  } finally {
    owned.forEach((o) => o.delete());
  }
}

/** Whether a compartment's floor and a tile overlap (more than touch). */
function floorOverlaps(c: Compartment, t: Rect): boolean {
  return Math.min(c.x + c.w, t.x + t.w) - Math.max(c.x, t.x) > 1e-6 && Math.min(c.y + c.d, t.y + t.d) - Math.max(c.y, t.y) > 1e-6;
}

/** Layers for a finish of size `r` at about `step` each. */
const layerCount = (r: number, step: number) => Math.min(Math.max(Math.ceil(r / step), 4), MAX_LAYERS);

/**
 * Runs of consecutive layers, as [first, end) indices, whose reaches stay within
 * `tol` of the run's first. `reaches` shrink layer by layer.
 */
function scoopGroups(reaches: number[], tol: number): [number, number][] {
  const groups: [number, number][] = [];
  for (let i = 0; i < reaches.length; ) {
    let j = i + 1;
    while (j < reaches.length && reaches[i] - reaches[j] < tol) j++;
    groups.push([i, j]);
    i = j;
  }
  return groups;
}

/**
 * How far, on average between depths `a` and `b`, a quarter circle of radius r stands
 * off the face it meets at depth r: r - sqrt(r² - (r - t)²) averaged over t. A layer
 * set in by this much holds exactly the volume of the curve over it.
 */
function arcInset(r: number, a: number, b: number) {
  // ∫ sqrt(r² - u²) du
  const area = (u: number) => (u * Math.sqrt(r * r - u * u) + r * r * Math.asin(u / r)) / 2;
  return r - (area(r - a) - area(r - b)) / (b - a);
}

/** An inside corner to finish: where, which way the compartment lies, how tall and how big. */
interface JunctionCorner {
  x: number;
  y: number;
  sx: 1 | -1;
  sy: 1 | -1;
  /** Height of the lower of the two faces, mm. */
  h: number;
  /** Leg length, kept under half the compartment, mm. */
  size: number;
  /** The dividers forming the corner (none for an outer wall). */
  dividerIds: string[];
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Inside corners where a divider meets a wall or another divider. Corners
 * between two outer walls are left to the tray's corner radius. Where a seam
 * runs along a divider, its wall face stands `seamShare` further into the
 * compartment, and the corner moves with it.
 */
function junctionCorners(design: Design, compartments: Compartment[], dividers: DividerBox[], cuts: Cut[]): JunctionCorner[] {
  if (design.junction.style === "none" || design.junction.size <= 0) return [];
  const { wall, tileGap: gap } = design;
  const sw = seamWallThickness(design);
  const rim = insertSize(design).h;
  // The face at x = at (axis "x") or y = at (axis "y"), along the other axis
  // from `p` toward `dir`, and where it really stands: computed as generate()
  // places the divider's wall pieces, so the finish meets it exactly (a face off
  // by rounding leaves slivers).
  const face = (axis: "x" | "y", at: number, p: number, dir: 1 | -1) => {
    const probe = p + dir * PROBE;
    let found: { v: DividerBox; r: Rect } | undefined;
    for (const v of dividers) {
      const [lo, len, s0, sLen] = axis === "x" ? [v.x, v.w, v.y, v.d] : [v.y, v.d, v.x, v.w];
      if ((near(lo, at) || near(lo + len, at)) && s0 < probe && probe < s0 + sLen) {
        found = { v, r: v };
        break;
      }
    }
    if (!found) return { h: rim, id: null, at };
    const { v, r } = found;
    const h = dividerHeight(design, v.height);
    const [lo, len] = axis === "x" ? [r.x, r.w] : [r.y, r.d];
    // A wall-thick piece a divider seam runs along: the divider's band, or a jog in line with a seam.
    if (!near(len, wall)) return { h, id: v.id, at };
    const centre = lo + len / 2;
    const cut = cuts.some(
      (k) => k.kind === "divider" && k.axis === axis && near(k.position, centre) && k.span[0] - 1e-6 <= p && p <= k.span[1] + 1e-6,
    );
    const high = at > centre;
    const shifted = cut ? (high ? centre + gap / 2 + sw : centre - gap / 2 - sw) : high ? centre - wall / 2 + wall : centre - wall / 2;
    return { h, id: v.id, at: shifted };
  };
  // Where wall pieces with a face at x = at (axis "x") or y = at start or end along it:
  // joints between pieces in line (a jog and the divider running on from it), and ends.
  const joints = (axis: "x" | "y", at: number) =>
    dividers.flatMap((r) => {
      const [lo, len, s0, sLen] = axis === "x" ? [r.x, r.w, r.y, r.d] : [r.y, r.d, r.x, r.w];
      return near(lo, at) || near(lo + len, at) ? [s0, s0 + sLen] : [];
    });
  const out: JunctionCorner[] = [];
  for (const c of compartments) {
    for (const { x, y, sx, sy, runX, runY } of floorCorners(c)) {
      // Just under half, so finishes in neighbouring corners never touch.
      let size = Math.min(design.junction.size, 0.45 * Math.min(runX, runY));
      const a = face("x", x, y, sy);
      const b = face("y", y, x, sx);
      if (a.id === null && b.id === null) continue;
      // A leg ending right on a joint of the face it runs along (a jog as long as the
      // finish, with a divider running on in line from it) leaves its edge on the
      // joint's, and the union can leave the tile open there: it stops short of it.
      for (const [from, dir, along] of [
        [b.at, sy, [...joints("x", x), ...joints("x", a.at)]],
        [a.at, sx, [...joints("y", y), ...joints("y", b.at)]],
      ] as const) {
        for (const j of along) {
          const reach = (j - from) * dir;
          if (reach > MIN_BAND && Math.abs(reach - size) < MIN_BAND) size = reach - MIN_BAND;
        }
      }
      out.push({
        x: a.at,
        y: b.at,
        sx,
        sy,
        h: Math.min(a.h, b.h),
        size,
        dividerIds: [a.id, b.id].filter((id): id is string => id !== null),
      });
    }
  }
  return out;
}

/** How far past a corner a face is looked for, mm: well inside any wall piece. */
const PROBE = 1e-3;

/** The four corners of a compartment's floor, which way the floor lies from each (sx, sy), and how far it runs from there along x and y (w and d). */
function floorCorners(c: Compartment): { x: number; y: number; sx: 1 | -1; sy: 1 | -1; runX: number; runY: number }[] {
  return [
    { x: c.x, y: c.y, sx: 1, sy: 1, runX: c.w, runY: c.d },
    { x: c.x, y: c.y + c.d, sx: 1, sy: -1, runX: c.w, runY: c.d },
    { x: c.x + c.w, y: c.y, sx: -1, sy: 1, runX: c.w, runY: c.d },
    { x: c.x + c.w, y: c.y + c.d, sx: -1, sy: -1, runX: c.w, runY: c.d },
  ];
}

/**
 * A compartment beside a seam loses `loss` (`seamShare`) on that side. Only seams
 * whose span overlaps the compartment count, and each side shrinks once even
 * when a cross seam splits the divider into several cut segments.
 */
function shrinkBesideSeams(
  c: Compartment,
  cuts: { axis: "x" | "y"; position: number; span: [number, number] }[],
  wall: number,
  loss: number,
): Compartment {
  const sides = { left: false, right: false, front: false, back: false };
  for (const cut of cuts) {
    const [a0, a1] = cut.axis === "x" ? [c.y, c.y + c.d] : [c.x, c.x + c.w];
    if (Math.min(a1, cut.span[1]) - Math.max(a0, cut.span[0]) <= 1e-6) continue;
    if (cut.axis === "x") {
      if (near(c.x + c.w, cut.position - wall / 2)) sides.right = true;
      if (near(c.x, cut.position + wall / 2)) sides.left = true;
    } else {
      if (near(c.y + c.d, cut.position - wall / 2)) sides.back = true;
      if (near(c.y, cut.position + wall / 2)) sides.front = true;
    }
  }
  const out = { ...c };
  if (sides.left) (out.x += loss), (out.w -= loss);
  if (sides.right) out.w -= loss;
  if (sides.front) (out.y += loss), (out.d -= loss);
  if (sides.back) out.d -= loss;
  return out;
}
