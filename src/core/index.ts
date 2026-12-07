// Core: pure, deterministic design -> tiles generator. No DOM, no host.
import Module from "manifold-3d/manifold.js";
import { dividerHeight, dividerNotch, innerRegion, insertSize, validateDesign, type Design } from "./design.js";
import { computeLayout, type Compartment, type DividerBox, type EffectiveNotch } from "./layout.js";
import { encodeStl } from "./stl.js";
import { planTiles, type Cut } from "./tiles.js";

export {
  DEFAULTS,
  DesignError,
  JUNCTION_STYLES,
  addDividerAtSeam,
  defaultsOf,
  dividerHeight,
  insertSize,
  layoutOf,
  newDesign,
  validateDesign,
  type Design,
  type Junction,
  type JunctionStyle,
  type UserDefaults,
} from "./design.js";
export { createHistory, type History } from "./history.js";
export { CURRENT_SCHEMA, loadDefaults, loadDesign, migrateDesign, serializeDesign, type Migration } from "./persist.js";
export {
  canRemoveDivider,
  dividerInfo,
  dividerRange,
  enableSeam,
  equalParts,
  moveDivider,
  removeDivider,
  setDividerHeight,
  setNotch,
  setSeam,
  splitCell,
  type Axis,
  type Compartment,
  type DividerBox,
  type LayoutNode,
  type EffectiveNotch,
  type NotchOverride,
  type NotchSize,
  type Position,
  type Rect,
  type SeamMode,
} from "./layout.js";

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
  | { kind: "tileTooLarge"; message: string; tileId: string }
  | {
      kind: "oversizeCompartment";
      message: string;
      compartmentId: string;
      axis: "x" | "y";
      /** The (first) forced floor seam's centreline, insert coordinates, mm. */
      forcedSeamPosition: number;
      /** Every forced seam line through this compartment on this axis, ascending. */
      forcedSeamPositions: number[];
    }
  | { kind: "seamNotPossible"; message: string; dividerId: string };

export type GeneratedDivider = DividerBox & {
  seam: boolean;
  effectiveHeight: number;
  effectiveNotch: EffectiveNotch | null;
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
  layout: { compartments: Compartment[]; dividers: GeneratedDivider[] };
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
export async function initGeometry(wasmBinary?: Uint8Array): Promise<void> {
  if (wasm) return;
  const config = wasmBinary ? ({ wasmBinary } as unknown as Parameters<typeof Module>[0]) : undefined;
  const loaded = await Module(config);
  loaded.setup();
  wasm = loaded;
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

  /**
   * A U-shaped notch cutter for a divider `h` tall: `width` wide, `depth` down
   * from its top (bottom corners rounded with radius min(width/2, depth)),
   * centred at `along` on the divider and reaching `half` either side of its
   * centreline `across`. Runs 1 mm past the top so no skin is left.
   */
  const notchCutter = (width: number, depth: number, h: number, along: number, across: number, half: number, axis: "x" | "y") => {
    const r = Math.min(width / 2, depth);
    const z0 = h - depth;
    const corner = (u: number) => own(own(CrossSection.circle(r, CIRCLE_SEGMENTS)).translate([u, z0 + r]));
    const top = own(own(CrossSection.square([width, h + 1 - z0 - r])).translate([along - width / 2, z0 + r]));
    const profile = own(CrossSection.hull([corner(along - width / 2 + r), corner(along + width / 2 - r), top]));
    // Profile (u, z) extruded along e, then turned so e runs across the divider:
    // rotating 90° about X takes (u, z, e) to (u, -e, z).
    const prism = own(own(own(profile.extrude(2 * half)).rotate([90, 0, 0])).translate([0, across + half, 0]));
    // A divider on axis "x" runs along Y: swap X and Y.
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
    const { compartments, dividers } = computeLayout(design.layout, innerRegion(design), wall);
    const gap = design.tileGap;
    const usable = { w: design.bed.w - 2 * design.bedMargin, d: design.bed.d - 2 * design.bedMargin };
    const { tiles: planned, cuts, unmet } = planTiles(size, { dividers, compartments }, usable, wall, gap);
    const seamIds = new Set(cuts.flatMap((c) => (c.dividerId ? [c.dividerId] : [])));

    // Dividers stand on the tray bottom (overlapping the floor) at full height.
    // Where a seam runs along a divider (a cross seam may leave part of it
    // uncut), it becomes two full walls, one per tile, around the gap.
    const cutters = new Map<string, Deletable & Parameters<typeof shell.subtract>[0]>();
    const walls = dividers.flatMap((v) => {
      const h = dividerHeight(design, v.height);
      const cube = (x: number, y: number, w: number, d: number) =>
        own(own(Manifold.cube([w, d, h])).translate([x, y, 0]));
      const [s0, s1] = v.axis === "x" ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      const c = v.axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
      // An end at a straight stretch of outer wall runs half a wall into it: a face only
      // touching the wall's can survive the union as a zero-thickness seam, opening the
      // mesh. In a rounded corner the wall is thicker and already holds the end; there
      // the pieces are trimmed to the outline instead, or they would poke through it.
      const [along, across] = v.axis === "x" ? [size.d, size.w] : [size.w, size.d];
      const reach = gap / 2 + wall;
      const straight = c - reach >= cornerRadius && c + reach <= across - cornerRadius;
      const runFrom = straight && near(s0, wall) ? s0 - wall / 2 : s0;
      const runTo = straight && near(s1, along - wall) ? s1 + wall / 2 : s1;
      const cutSpans = cuts
        .filter((k) => k.dividerId === v.id)
        .map((k) => [Math.max(runFrom, k.span[0]), Math.min(runTo, k.span[1])] as const)
        .filter(([a, b]) => b > a)
        .sort((a, b) => a[0] - b[0]);
      // A wall piece along the divider from `a` to `b`, `at` across, `t` thick.
      const piece = (a: number, b: number, at: number, t: number) => {
        const p = v.axis === "x" ? cube(at, a, t, b - a) : cube(a, at, b - a, t);
        return straight ? p : own(p.intersect(outer));
      };
      const out = [];
      let from = runFrom;
      for (const [a, b] of cutSpans) {
        if (a > from) out.push(piece(from, a, c - wall / 2, wall));
        out.push(piece(a, b, c - gap / 2 - wall, wall), piece(a, b, c + gap / 2, wall));
        from = Math.max(from, b);
      }
      if (from < runTo) out.push(piece(from, runTo, c - wall / 2, wall));
      const notch = dividerNotch(design, h, v.notch);
      if (!notch) return out;
      // The notch is cut from this divider's own pieces only, so it never
      // touches the outer walls or a divider that butts against this one.
      const cutter = notchCutter(notch.width, notch.depth, h, (s0 + s1) / 2, c, wall + gap / 2 + 1, v.axis);
      cutters.set(v.id, cutter);
      return out.map((p) => own(p.subtract(cutter)));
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
      // A finger notch in either face cuts the finish too.
      for (const id of dividerIds) {
        const cutter = cutters.get(id);
        if (cutter) finish = own(finish.subtract(cutter));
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
    // A seam gap is filled too; clipping the tiles takes it out again.
    if (design.scoop > 0) {
      const r = design.scoop;
      const free = own(pocketProfile.subtract(own(tray.slice(floor + SLICE_OFF))));
      const n = layerCount(r, LAYER);
      const z = (i: number) => floor + (r * i) / n;
      // A band thinner than MIN_BAND is a sliver no printer shows; it only breaks the
      // mesh. The reach shrinks with height, so the layers kept are the lowest ones.
      const reaches = Array.from({ length: n }, (_, i) => arcInset(r, (r * i) / n, (r * (i + 1)) / n)).filter((v) => v >= MIN_BAND);
      const m = reaches.length;
      if (m) {
        const groups = scoopGroups(reaches, SCOOP_TOL);
        // Reaches a quarter wall into the walls so no face lies on theirs, and starts
        // inside the floor so it joins it without a coplanar bottom.
        const block = own(own(own(free.offset(wall / 4, "Miter")).extrude(z(m) - floor / 2)).translate([0, 0, floor / 2]));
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
    // outer wall) is left alone, so only exposed edges are finished. Done per tile,
    // so the ends of walls at a seam are finished too and no clip runs through a finish.
    const top = design.topEdge;
    const heights = [...new Set([size.h, ...dividers.map((v) => dividerHeight(design, v.height))].map((z) => +z.toFixed(6)))];
    const finishTop = (solid: typeof tray) => {
      if (top.style === "none" || top.size <= 0) return solid;
      const r = top.size;
      const n = layerCount(r, LAYER);
      const cuts = heights.flatMap((H) => {
        const at = own(solid.slice(H - SLICE_OFF));
        const above = own(solid.slice(H + SLICE_OFF));
        // Reaches a little past the faces into open air, and stops a little short of
        // taller material, so no face of the cut lies on a face of the tray. Where a wall
        // runs on past H the two slices should match, but float noise (worst with a scoop,
        // whose cove adds vertices to the walls) leaves slivers between them; a sliver cut
        // pinches the wall open. Taller reaches a hair further, so none are left.
        const taller = own(above.offset(EDGE_OVERSHOOT + MIN_BAND / 10, "Miter"));
        const reach = own(own(at.offset(EDGE_OVERSHOOT, "Miter")).subtract(taller));
        // The inset shrinks with depth, so the layers kept are the top ones.
        const insets = Array.from({ length: n }, (_, i) => {
          const [a, b] = [(r * i) / n, (r * (i + 1)) / n];
          return top.style === "chamfer" ? r - (a + b) / 2 : arcInset(r, a, b);
        }).filter((v) => v >= MIN_BAND);
        const m = insets.length;
        if (!m) return [];
        // One block over the edges, less what each layer keeps (as with the scoop,
        // carving is far faster than merging stacked bands). Deeper layers keep more,
        // so each kept layer runs down through the block from its own top; the top
        // one runs up past it.
        const z = (i: number) => H - (r * i) / n;
        const block = own(own(reach.extrude(H + 1 - z(m))).translate([0, 0, z(m)]));
        const keeps = insets.map((inset, i) => {
          const kept = own(own(at.offset(-inset, "Round", 2, CIRCLE_SEGMENTS)).simplify(MIN_BAND / 10));
          const z1 = i === 0 ? H + 2 : z(i);
          return own(own(kept.extrude(z1 - z(m) + 1)).translate([0, 0, z(m) - 1]));
        });
        return [own(block.subtract(own(Manifold.union(keeps))))];
      });
      if (!cuts.length) return solid;
      // The cuts leave edges a float apart where their layers meet the tray; collapse them.
      return own(own(solid.subtract(own(Manifold.union(cuts)))).simplify(MIN_BAND / 100));
    };

    const tiles: Tile[] = planned.map((t) => {
      const clip = own(own(Manifold.cube([t.w, t.d, size.h + 2])).translate([t.x, t.y, -1]));
      const clipped = own(tray.intersect(clip));
      lap("clip", clipped);
      let solid = own(finishTop(clipped).translate([-t.x, -t.y, 0]));
      // A rotated tile is turned 90° so it drops straight onto the bed.
      if (t.rotated) solid = own(own(solid.rotate([0, 0, 90])).translate([t.d, 0, 0]));
      lap("topEdge", solid);
      const stl = encodeStl(solid.getMesh());
      lap("stl");
      return {
        id: t.id,
        row: t.row,
        col: t.col,
        rotated: t.rotated,
        footprint: { x: t.x, y: t.y, w: t.w, d: t.d },
        fits: t.fits,
        stl,
      };
    });

    const bedText = `${+usable.w.toFixed(1)} × ${+usable.d.toFixed(1)} mm`;
    const warnings: Warning[] = [];
    // One warning per compartment and axis, listing its forced lines (a line
    // split into segments by other seams counts once).
    const forced = new Map<string, { compartmentId: string; axis: "x" | "y"; positions: Set<number> }>();
    // A line through several oversized compartments' floors (one seam across a
    // row of them) counts for each of them, not only the one it was planned for
    // (#117). A small compartment it also crosses isn't larger than the bed.
    const crossed = (cut: Cut) =>
      compartments.filter((c) => {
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
      const shown = all.map((v) => `${+v.toFixed(1)}`).join(", ");
      warnings.push({
        kind: "oversizeCompartment",
        compartmentId,
        axis,
        forcedSeamPosition: all[0],
        forcedSeamPositions: all,
        message:
          `Compartment ${compartmentId} is larger than the usable bed (${bedText}), so its floor is split at ` +
          `${axis} = ${shown} mm (dashed line${all.length > 1 ? "s" : ""}). Add a divider there to hide the seam.`,
      });
    }
    for (const id of unmet) {
      warnings.push({
        kind: "seamNotPossible",
        dividerId: id,
        message: `Divider ${id} is set to seam on, but it doesn't run across a whole tile, so it can't carry a seam. Turn on a seam on the divider it ends at.`,
      });
    }
    for (const t of planned) {
      if (t.fits) continue;
      warnings.push({
        kind: "tileTooLarge",
        tileId: t.id,
        message:
          `Tile ${t.id} is ${t.w.toFixed(1)} × ${t.d.toFixed(1)} mm but the usable bed is ${bedText} ` +
          `(bed minus ${design.bedMargin} mm margin per side), and no seam can split it: no divider runs across it, the ones that do are set to seam off, ` +
          `or a forced floor seam would land on a divider. Add a divider across it, turn a divider's seam back on, or use a larger bed or smaller margin.`,
      });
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
    return {
      tiles,
      seams,
      warnings,
      layout: {
        // Forced seams cut only the floor; no wall is added beside them.
        compartments: compartments.map((c) => shrinkBesideSeams(c, dividerCuts, wall, gap)),
        dividers: dividers.map((v) => {
          const h = dividerHeight(design, v.height);
          return { ...v, seam: seamIds.has(v.id), effectiveHeight: h, effectiveNotch: dividerNotch(design, h, v.notch) };
        }),
      },
    };
  } finally {
    owned.forEach((o) => o.delete());
  }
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
 * runs along a divider, its wall face stands (wall + gap) / 2 further into the
 * compartment, and the corner moves with it.
 */
function junctionCorners(design: Design, compartments: Compartment[], dividers: DividerBox[], cuts: Cut[]): JunctionCorner[] {
  if (design.junction.style === "none" || design.junction.size <= 0) return [];
  const { wall, tileGap: gap } = design;
  const rim = insertSize(design).h;
  // The face at x = at (axis "x") or y = at (axis "y"), through `p` on the other axis,
  // and where it really stands: computed as generate() places the divider's wall pieces,
  // so the finish meets it exactly (a face off by rounding leaves slivers).
  const face = (axis: "x" | "y", at: number, p: number) => {
    const v = dividers.find((v) => {
      const [lo, len, s0, sLen] = axis === "x" ? [v.x, v.w, v.y, v.d] : [v.y, v.d, v.x, v.w];
      return v.axis === axis && (near(lo, at) || near(lo + len, at)) && s0 - 1e-6 <= p && p <= s0 + sLen + 1e-6;
    });
    if (!v) return { h: rim, id: null, at };
    const centre = axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2;
    const cut = cuts.some((k) => k.dividerId === v.id && k.span[0] - 1e-6 <= p && p <= k.span[1] + 1e-6);
    const high = at > centre;
    const face = cut ? (high ? centre + gap / 2 + wall : centre - gap / 2 - wall) : high ? centre - wall / 2 + wall : centre - wall / 2;
    return { h: dividerHeight(design, v.height), id: v.id, at: face };
  };
  const out: JunctionCorner[] = [];
  for (const c of compartments) {
    // Just under half, so finishes in neighbouring corners never touch.
    const size = Math.min(design.junction.size, 0.45 * Math.min(c.w, c.d));
    for (const [x, sx] of [[c.x, 1], [c.x + c.w, -1]] as const) {
      for (const [y, sy] of [[c.y, 1], [c.y + c.d, -1]] as const) {
        const a = face("x", x, y);
        const b = face("y", y, x);
        if (a.id === null && b.id === null) continue;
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
  }
  return out;
}

/**
 * A compartment beside a seam loses (wall + gap) / 2 on that side. Only seams
 * whose span overlaps the compartment count, and each side shrinks once even
 * when a cross seam splits the divider into several cut segments.
 */
function shrinkBesideSeams(
  c: Compartment,
  cuts: { axis: "x" | "y"; position: number; span: [number, number] }[],
  wall: number,
  gap: number,
) {
  const loss = (wall + gap) / 2;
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
