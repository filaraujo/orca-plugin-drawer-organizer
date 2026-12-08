// 2D top view of the tray, the view's lower layer, drawn in plan px (front at
// the bottom; at Top, plan px are screen px):
// - click a compartment to select it; then near one of its walls a ghost
//   divider runs away from that wall (snaps to the centre and to dividers
//   within 4 mm, Alt flips it, orange when a part would be under 5 mm); a
//   click places it. In its middle, faint bands and stubs hint at the walls
// - click a wall to select all of it, every time; drag it to move all of it.
//   A seam selects both its walls. The drawer's walls can't be picked (#180)
// - a selected compartment shows a band along each edge that can move: drag
//   one to move only that edge (the wall steps, #151), Alt-drag the whole wall.
//   Drags snap to in-line walls within 4 mm (a dashed guide) and start once
//   the press has travelled 2.5 mm, so a plain click only selects
// - a moved segment steps its wall and notches the compartment it moves into
// - every tile its own piece: a white gap along each seam, each tile walled
//   all round except along a forced floor seam (ticks mark its ends); tile
//   ids; compartments in their colours (one per printed piece, #123), the same on every tile one spans
//   (no tile tints, #100), grey finger notches, bare "H40" custom heights, ruler
//   strips on the front and left edges
// - exploded, the pieces slide apart and everything on a tile moves with it
// - read-only unless the view is at rest at Top (`editable`)
// - reports which legend marks it draws; one kind can be highlighted (teal, the rest veiled)
import { segmentKey, type Axis, type Compartment, type CrossingState, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import { capture, s } from "./dom.js";
import { mm } from "./format.js";
import { isShrunk, planMarks, type MarkKind } from "./legend.js";
import type { CellColor } from "./cellcolors.js";
import { INK, TEAL } from "./modelface.js";
import type { Exploded, ExplodedTile } from "./pieces.js";
import { edgeBand, edgeZone, inMiddle, placeGhost, zoneDepths, type EdgeSide, type Ghost } from "./placement.js";
import { fillGaps, floorRects, mainPart, notchAxes, onFloor, notchCentre, outlineEdges, outlinedByFloor, pieceGap, sizeTexts, wallPieces } from "./floorshape.js";
import { DRAG_MM, inlineSnap } from "./wallpick.js";
import { SEAM_GAP_PX, forcedTicks, outerWallLines, roundRect, tilePiece, wallOutlines, type Box, type ForcedSeam } from "./tileshape.js";

/**
 * `piece`: a printed piece picked in the strip (#125), all its compartments selected; `id` is its first.
 * `cells`: compartments shift-clicked on the plan (#182), two or more; `id` is the first.
 * A divider is selected whole (#180), unless it is cut at a crossing (#181): then `part` is the
 * part clicked, its segments' keys, a wall of its own.
 */
export type Selection = { kind: "cell" | "divider"; id: string; piece?: readonly string[]; cells?: readonly string[]; part?: readonly string[] } | null;

/** The compartments a selection holds: a piece's, the shift-clicked ones, or the one. */
export const selectedCells = (sel: Selection): readonly string[] => (sel?.kind === "cell" ? (sel.piece ?? sel.cells ?? [sel.id]) : []);

/**
 * A shift-click on compartment `id` (#182): added to the compartments selected,
 * or taken out when it is one of them. Null when the selection is no compartment.
 */
export function toggleCell(sel: Selection, id: string): Selection {
  if (sel?.kind !== "cell") return null;
  const ids = [...selectedCells(sel)];
  const at = ids.indexOf(id);
  if (at >= 0) ids.splice(at, 1);
  else ids.push(id);
  if (!ids.length) return null;
  return ids.length === 1 ? { kind: "cell", id: ids[0] } : { kind: "cell", id: ids[0], cells: ids };
}

/**
 * An edge of the selected compartment that can move (#180): on divider `id`
 * along `axis`, on the compartment's `side` (0 left / front, 1 right / back);
 * `on` the one its Size row moves (the E1 pick, #134); `segments` its
 * segments' keys when only they move, not the whole divider.
 */
export interface PlanEdge {
  id: string;
  axis: Axis;
  side: 0 | 1;
  on: boolean;
  segments?: string[];
}

/**
 * A crossing on the plan (#181): where walls meet in line from both sides of
 * a wall, or across a seam. `key` names it to `PlanEvents.crossing`; `state`
 * the wall running through (`x` front to back, `y` left to right, or both).
 */
export interface PlanCrossing {
  key: string;
  x: number;
  y: number;
  state: CrossingState;
  /** Across a tile seam: only joined or not. */
  seam: boolean;
}

/**
 * The crossing at a point (mm), if one is there: after a click a flip may
 * rename it (its dividers regroup), but it stays where it was.
 */
export function crossingAt(crossings: readonly PlanCrossing[], x: number, y: number): PlanCrossing | undefined {
  return crossings.find((c) => Math.abs(c.x - x) < 1e-6 && Math.abs(c.y - y) < 1e-6);
}

/** A crossing mark's words: which wall runs through, and that a click changes it. */
export function crossingLabel(c: Pick<PlanCrossing, "state" | "seam">): string {
  if (c.seam) return c.state === "both" ? "Joined across the tile seam · click to change" : "Tile seam runs through · click to change";
  const which = c.state === "both" ? "Both walls run" : c.state === "x" ? "Front-to-back wall runs" : "Left-to-right wall runs";
  return `${which} through · click to change`;
}

/** Whether a compartment is selected: itself, or in the selected piece. */
export const cellSelected = (sel: Selection, id: string) => selectedCells(sel).includes(id);

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  wall: number;
  /** Gap between tiles at a seam, mm: how wide the walls inside a printed piece get (#152). */
  tileGap: number;
  /** Inner sizes after seams (labels). */
  compartments: Compartment[];
  /** Compartments as laid out, before seams shrink them (hit areas, placement); a notched one's floor is its `parts` (#151). */
  raw: Map<string, Rect & { parts?: Rect[] }>;
  /** Each compartment's colour, by id (cellcolors.ts). */
  colors: Map<string, CellColor>;
  dividers: GeneratedDivider[];
  /** Every divider's wall segments, as laid out (#148). */
  segments: WallSegment[];
  forcedSeams: ForcedSeam[];
  /** Tiles to label (and outline when too large); empty for a single tile that fits. */
  tiles: { id: string; x: number; y: number; w: number; d: number; fits: boolean }[];
  selection: Selection;
  /** Dashed split preview: divider centrelines across a compartment. */
  preview: { cell: Rect; axis: Axis; centres: number[] } | null;
  /**
   * The selected compartment's Size rows (#134): the walls that move, each a teal band inside the compartment
   * along it (`side` 0: left / front, 1: right / back), and the other compartments they resize (hatched).
   */
  /** `segments`: a wall of moved segments (#173), by key: only those move. */
  resize?: { moving: { id: string; axis: Axis; side: 0 | 1; segments?: string[] }[]; resized: string[] } | null;
  /** The selected compartment's edges that can move (#180): a band along each, dragged to move it. */
  edges?: PlanEdge[];
  /** Every crossing (#181): a square with a bar along the wall(s) running through, the same selected or not. */
  crossings?: PlanCrossing[];
  /** Dividers joined to the selected one across crossings (#181): one wall, teal with it. */
  joined?: readonly string[];
  /** Parts of other walls cut at crossings joined to the selected part (#181), their segments: teal with it. */
  joinedSegments?: readonly WallSegment[];
  /** Merged compartments (#182), by id. */
  merged?: ReadonlySet<string>;
  /** The cells of each merged compartment, as laid out (#199): a divider is placed across the one under the pointer. */
  mergedParts?: ReadonlyMap<string, readonly (Rect & { id: string })[]>;
  /** Whether a divider across cell `cellId` of a merged compartment at `u` can go (#199): one side must keep it whole. */
  splits?: (cellId: string, axis: Axis, u: number) => boolean;
}

/** The ghost refused because neither side would keep a merged compartment in one piece (#199). */
export const SPLITS_MERGE = "Would cut it in two";

/** Where and how the view shows the plan. */
export interface PlanFrame {
  /** The layer's size, px. */
  width: number;
  height: number;
  /** px per mm. */
  k: number;
  /** Plan px of the insert's front-left corner. */
  ox: number;
  oy: number;
  exploded: Exploded;
  editable: boolean;
  /** Compartment labels' opacity (they fade with tilt). */
  labelOpacity: number;
}

export interface PlanEvents {
  select(sel: Selection): void;
  /**
   * A whole wall's drag begins, pressed at `along` mm along it; `drag` calls
   * follow until `done`. A wall cut at a crossing (#181) moves the part pressed.
   */
  dragStart(divider: GeneratedDivider, along: number): void;
  /**
   * A press on the band of the selected compartment's edge (#180): its drag
   * moves only that edge, or the whole wall (`whole`: Alt held).
   */
  edgeStart(cellId: string, edge: PlanEdge, whole: boolean): void;
  /**
   * The wall (or edge) moved `deltaMm` along its axis since the drag started;
   * `snapped`: lined up with another wall, exactly, so not snapped to 0.5 mm.
   */
  drag(deltaMm: number, done: boolean, snapped?: boolean): void;
  /** A click on the drawer's own wall: it can't be picked here (#180). */
  outerWall(): void;
  /** A click on a crossing's mark (#181): its next state. */
  crossing(key: string): void;
  /** Place a divider: `u` is the first part's inner length (mm). `cellId` is a layout cell: of a merged compartment, the one it goes across (#199). */
  place(cellId: string, axis: Axis, u: number): void;
}

const ORANGE = "#C2410C";
/** Dividers and walls, px. */
const DIV_PX = 3;
/** Tile ids: end and baseline this far in from the tile's right and front edges, px (the 3D model's ids match). */
export const TILE_ID_INSET = DIV_PX + 8;
/** Edge zones of the selected compartment: hinted, and the one a ghost comes from (orange when refused). */
const ZONE_HINT = "rgba(11,122,112,.06)";
const ZONE_ON = "rgba(11,122,112,.10)";
const ZONE_BAD = "rgba(194,65,12,.10)";
/** Glow on a parallel divider the ghost lines up with. */
const ALIGN_GLOW = "rgba(11,122,112,.25)";
const ALIGN_PX = 10;
/** Track stubs on the walls of the selected compartment, px. */
const STUB_PX = 16;
/** Ghost sizes: gap from the line, px. */
const SIZE_GAP_X = 7;
const SIZE_GAP_Y = 11;
/** A nudge off a wall or line into the side wanted, mm: picks the tile there when apart. */
const NUDGE_MM = 0.01;
/** Finger notch section of a divider; on a selected divider. */
const NOTCH = "#C3C9D0";
const NOTCH_SEL = "#9CCFC9";
/** A band along a movable edge of the selected compartment: at most this deep, px (and never past the ghost zone, #180). */
const BAND_PX = 18;
/** A notched compartment's selection outline: this far inside its walls' centre, mm, so a line on a seam stays on its own tile. */
const OUTLINE_IN = 0.02;
/** Selected divider's end handles, px. */
const HANDLE_PX = 8;
/** A crossing's mark (#181), mm: a white square with an ink border, and a bar this long and thick along each wall running through. */
export const CROSSING_MM = { square: 9, bar: 13, barWidth: 2.2, border: 1.1, radius: 1.5 };
/** The fewest px per mm a crossing mark is drawn at, so it stays big enough to click when the plan is small. */
const CROSSING_MIN_K = 1.4;
/** Ruler strips (plan front and left edges; the model's height in 3D): gap from the edge and thickness, px. */
export const STRIP_GAP = 10;
export const STRIP_PX = 22;

/** The part of `r` inside `f`: none, or one rectangle. */
const clip = (r: Rect, f: Rect): Rect[] => {
  const x0 = Math.max(r.x, f.x);
  const y0 = Math.max(r.y, f.y);
  const x1 = Math.min(r.x + r.w, f.x + f.w);
  const y1 = Math.min(r.y + r.d, f.y + f.d);
  return x1 > x0 && y1 > y0 ? [{ x: x0, y: y0, w: x1 - x0, d: y1 - y0 }] : [];
};

/** Elements that are the drawer: dragging on them edits, never orbits. */
export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], [data-drawer-wall], [data-crossing]";

/** Veil over the plan while a legend row is hovered. */
const VEIL_OPACITY = 0.6;
/** Ring around a highlighted finger notch: gap from the notch, px. */
const RING_GAP = 3;
/** Its stroke width, px. */
const RING_PX = 2;

/** No highlight copies yet, for every kind. */
const noMarks = (): Record<MarkKind, SVGElement[]> => ({ seam: [], forced: [], notch: [], height: [], shrunk: [] });

/** `onMarks` hears which legend marks the plan draws, each time its input changes. */
export function createPlan(host: HTMLElement, events: PlanEvents, onMarks: (kinds: MarkKind[]) => void) {
  const svg = s("svg", { class: "plan" });
  host.append(svg);

  let input: PlanInput | undefined;
  let frame: PlanFrame | undefined;
  let k = 1; // px per mm
  /** A wall or edge being dragged: where the press started (px), its line now (mm), and the lines it may snap to. */
  let drag: { start: number; axis: Axis; moved: boolean; line: number; snaps: number[] } | null = null;
  /** The dashed guide of an in-line snap, while a drag holds it. */
  let guide: { axis: Axis; at: number } | null = null;
  let justDragged = false;
  /** The crossing mark with focus (#181), by where it is (mm): a redraw gives focus to the mark there, so the keyboard can cycle on. */
  const focusedCrossing = new WeakMap<Element, { x: number; y: number }>();
  /** The compartment whose edge band is pressed: a press that never travels places its ghost divider. */
  let bandPress: string | null = null;
  /**
   * Placing a divider in the selected compartment, from where the pointer is:
   * in its middle a hint (no ghost), near a wall a ghost. Null elsewhere.
   */
  /** `part`: the cell of a merged compartment the divider goes across (#199). */
  let placing: { cellId: string; part?: string; cell: Rect; pointer: { x: number; y: number }; ghost: { axis: Axis; side: EdgeSide; g: Ghost; apart?: boolean } | null } | null = null;
  /** The last answer of `input.splits`, for a pointer that stays put. */
  let splitsLast: { input: PlanInput; key: string; ok: boolean } | null = null;
  const splitsMemo = (cellId: string, axis: Axis, u: number) => {
    if (!input?.splits) return true;
    const key = `${cellId}:${axis}:${Math.round(u * 1000)}`;
    if (splitsLast?.input !== input || splitsLast.key !== key) splitsLast = { input, key, ok: input.splits(cellId, axis, u) };
    return splitsLast.ok;
  };
  let lastPointer: { x: number; y: number } | null = null;
  let overDivider = false;
  let flip = false;
  const ghostLayer = s("g", { class: "ghost" });
  /** The inspector's split preview: hidden while a ghost shows. */
  const previewLayer = s("g", { class: "nohit" });
  /** Compartment size labels by id: a compartment's hides while a ghost shows in it. */
  const labelEls = new Map<string, SVGElement>();
  /** The legend kind highlighted; its marks drawn teal over a veil. */
  let hi: MarkKind | null = null;
  const hiLayer = s("g", { class: "nohit hi" });
  /** Teal copies of each kind's marks, from the last draw. */
  let hiMarks = noMarks();
  /** The printed piece hovered in the strip (its compartments' outer faces, mm), outlined dashed on its walls; a notched one by its region (#152). */
  let hover: (Rect & { region?: readonly Rect[] }) | null = null;
  const hoverLayer = s("g", { class: "nohit" });
  /** A drawer rectangle's outlines on the walls round it, one per tile, from the last draw. */
  let outlinesOf: ((rect: Rect) => string[]) | null = null;
  const paintHover = () =>
    hoverLayer.replaceChildren(
      ...(hover?.region && input && frame
        ? regionOutline(hover.region, { "stroke-dasharray": "7 5", class: "hover-outline" })
        : (hover && outlinesOf ? outlinesOf(hover) : []).map((d) =>
            s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, "stroke-dasharray": "7 5", class: "hover-outline" }),
          )),
    );
  /**
   * A notched compartment's or piece's outline on the walls round it (#152), step by
   * step: its floor's region (the walls inside a piece filled), teal lines per tile.
   */
  const regionOutline = (region: readonly Rect[], attrs: Record<string, string>) =>
    outlineEdges(region, input!.wall / 2 - OUTLINE_IN).flatMap((e) =>
      lineParts(e.vertical, e.at, e.a, e.b).map((q) =>
        s("line", { ...lineAt(e.vertical, e.at, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": DIV_PX, "stroke-linecap": "square", ...attrs }),
      ),
    );

  const X = (x: number) => (frame?.ox ?? 0) + x * k;
  const Y = (y: number) => (frame?.oy ?? 0) - y * k;
  const editable = () => !!frame?.editable;
  /** Pointer → insert mm, through the tile under it when apart; null between tiles. */
  const toMm = (e: { clientX: number; clientY: number }) => {
    const r = svg.getBoundingClientRect();
    const x = (e.clientX - r.left - (frame?.ox ?? 0)) / k;
    const y = ((frame?.oy ?? 0) - (e.clientY - r.top)) / k;
    return frame ? frame.exploded.unshift(x, y) : { x, y };
  };
  /** A line's parts, one per tile it crosses, each with its tile's shift. */
  const lineParts = (vertical: boolean, at: number, a: number, b: number) =>
    frame!.exploded
      .pieces(vertical ? { x: at - 0.01, y: a, w: 0.02, d: b - a } : { x: a, y: at - 0.01, w: b - a, d: 0.02 })
      .map((p) => (vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }));
  /** A compartment's extent across a line through it: front to back for a vertical line, left to right otherwise. */
  const across = (c: Rect, vertical: boolean): [number, number] => (vertical ? [c.y, c.y + c.d] : [c.x, c.x + c.w]);
  const lineAt = (vertical: boolean, at: number, a: number, b: number, dx: number, dy: number) =>
    vertical ? { x1: X(at + dx), x2: X(at + dx), y1: Y(a + dy), y2: Y(b + dy) } : { x1: X(a + dx), x2: X(b + dx), y1: Y(at + dy), y2: Y(at + dy) };

  /**
   * A stepped wall (#151), its pieces `t` thick, as lines on their centres: a
   * segment band runs along the wall, a jog (wider than the wall) across it at
   * its middle, and the bands reach into the jogs beside them so the line is
   * unbroken. Apart, a band is cut per tile it crosses (as `lineParts`), each
   * part with its tile; a jog moves with the tile under its middle. `a`, `b`: a
   * line's extent along the wall, mm.
   */
  const steppedLines = (pieces: readonly Rect[], vertical: boolean, t: number, line?: number) => {
    const runs = pieces.map((r) => {
      const across: [number, number] = vertical ? [r.x, r.x + r.w] : [r.y, r.y + r.d];
      const along: [number, number] = vertical ? [r.y, r.y + r.d] : [r.x, r.x + r.w];
      return { r, across, along, jog: across[1] - across[0] > t + 1e-6 };
    });
    return runs.flatMap((p, i) => {
      const mid = (p.along[0] + p.along[1]) / 2;
      if (p.jog) {
        const [dx, dy] = frame!.exploded.offsetAt(p.r.x + p.r.w / 2, p.r.y + p.r.d / 2);
        return [{ a: mid, b: mid, off: true, l: lineAt(!vertical, mid, p.across[0] + t / 2, p.across[1] - t / 2, dx, dy) }];
      }
      const midOf = (q: (typeof runs)[number] | undefined) => (q?.jog ? (q.along[0] + q.along[1]) / 2 : undefined);
      const at = (p.across[0] + p.across[1]) / 2;
      const off = line !== undefined && Math.abs(at - line) > 1e-6;
      return lineParts(vertical, at, midOf(runs[i - 1]) ?? p.along[0], midOf(runs[i + 1]) ?? p.along[1]).map((q) => ({ a: q.a, b: q.b, off, l: lineAt(vertical, at, q.a, q.b, q.dx, q.dy) }));
    });
  };
  /** A wall segment's centreline, one line per tile it crosses. */
  const segmentLines = (seg: WallSegment) => {
    const vertical = seg.axis === "x";
    const c = vertical ? seg.rect.x + seg.rect.w / 2 : seg.rect.y + seg.rect.d / 2;
    return lineParts(vertical, c, seg.from, seg.to).map((p) => lineAt(vertical, c, p.a, p.b, p.dx, p.dy));
  };
  /** Where a wall segment stands across its divider, mm. */
  const segmentLine = (seg: WallSegment) => (seg.axis === "x" ? seg.rect.x + seg.rect.w / 2 : seg.rect.y + seg.rect.d / 2);
  /**
   * The lines a drag on `axis` may snap to (#180): every wall's stretch in line
   * on that axis (a stepped wall's segments where they stand), less `skip`
   * (the segments that move) and the line the drag starts on.
   */
  const snapLines = (axis: Axis, start: number, skip: (seg: WallSegment) => boolean) => {
    const out = new Set<number>();
    for (const seg of input!.segments) {
      if (seg.axis !== axis || skip(seg)) continue;
      const at = segmentLine(seg);
      if (Math.abs(at - start) > 1e-6) out.add(Math.round(at * 1000) / 1000);
    }
    return [...out];
  };
  /** Begin a drag of a wall or edge standing on `line` (mm) across `axis`. */
  const beginDrag = (e: PointerEvent, axis: Axis, line: number, snaps: number[]) => {
    drag = { start: axis === "x" ? e.clientX : e.clientY, axis, moved: false, line, snaps };
    guide = null;
  };

  function draw() {
    if (!input || !frame) return;
    const { w, d } = input.size;
    const ex = frame.exploded;
    const split = ex.split;
    k = frame.k;
    svg.setAttribute("width", String(frame.width));
    svg.setAttribute("height", String(frame.height));
    svg.setAttribute("viewBox", `0 0 ${frame.width} ${frame.height}`);
    svg.classList.toggle("locked", !frame.editable);
    svg.style.setProperty("--lbl", String(frame.labelOpacity));
    const out: SVGElement[] = [];
    hiMarks = noMarks();
    const r = Math.min(input.cornerRadius * k, 10);
    /** Corner radii of a tile: rounded only at the insert's own corners. */
    const radii = ({ outer: o }: Pick<ExplodedTile, "outer">, rad: number) =>
      [o.left && o.back, o.right && o.back, o.right && o.front, o.left && o.front].map((round) => (round ? rad : 0));
    const whole = { id: "", region: { x0: 0, y0: 0, x1: w, y1: d }, outer: { left: true, right: true, front: true, back: true }, dx: 0, dy: 0 };
    // Every tile its own piece, assembled or apart: pulled in by half the seam gap on each cut edge.
    const pieces = (ex.tiles.length ? ex.tiles : [whole]).map((t) => ({ t, ...tilePiece(t, input!.forcedSeams, X, Y, { radius: r, stroke: DIV_PX }) }));
    /** A compartment's floor, notched or not, cut per tile. */
    const floorPieces = (c: Rect & { parts?: Rect[] }) => (c.parts ?? [c]).flatMap((r) => ex.pieces(r));
    const box = (b: Box) => ({ x: b.l, y: b.t, width: Math.max(b.r - b.l, 0), height: Math.max(b.b - b.t, 0) });

    // Ground: each tile's share of the drawer (the gap is drawn over it)
    for (const { t } of pieces) {
      const g = t.region;
      out.push(s("path", { d: roundRect(X(g.x0 + t.dx), Y(g.y1 + t.dy), (g.x1 - g.x0) * k, (g.y1 - g.y0) * k, radii(t, r)), fill: "#fff", "data-drawer": "" }));
    }

    // Compartments in their colours, each one colour across the tiles it spans, so tiles
    // don't read as compartments (#100); the gap and the walls are drawn over them.
    for (const [id, c] of input.raw) {
      const fill = input.colors.get(id)?.tint;
      if (!fill) continue;
      if (c.parts) {
        // A notched one (#151) as one path, so no seam shows between its parts.
        const d = floorPieces(c).map((p) => `M${X(p.x + p.dx)} ${Y(p.y + p.d + p.dy)}h${p.w * k}v${p.d * k}h${-p.w * k}z`).join("");
        out.push(s("path", { d, fill, class: "nohit", "data-cell-fill": id }));
        continue;
      }
      for (const p of floorPieces(c)) {
        out.push(s("rect", { x: X(p.x + p.dx), y: Y(p.y + p.d + p.dy), width: p.w * k, height: p.d * k, fill, class: "nohit", "data-cell-fill": id }));
      }
    }

    // Compartments a Size row also resizes: hatched teal (#134).
    if (input.resize?.resized.length) {
      out.push(
        s(
          "defs",
          {},
          s(
            "pattern",
            { id: "rz-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
            s("line", { x1: 0, y1: 0, x2: 0, y2: 8, stroke: TEAL, "stroke-opacity": 0.28, "stroke-width": 3 }),
          ),
        ),
      );
      for (const id of input.resize.resized) {
        const c = input.raw.get(id);
        if (!c) continue;
        for (const p of floorPieces(c)) {
          out.push(s("rect", { x: X(p.x + p.dx), y: Y(p.y + p.d + p.dy), width: p.w * k, height: p.d * k, fill: "url(#rz-hatch)", class: "nohit resized" }));
        }
      }
    }

    // The selected compartment's edges that can move (#180): a band inside it along each, the
    // one its Size row moves (#134) stronger. Pressed and dragged, it moves that edge; a plain
    // click goes on to the compartment (placing a divider there, as before).
    const bandCellId = input.selection?.kind === "cell" && !input.selection.piece && !input.selection.cells ? input.selection.id : undefined;
    const bandCell = bandCellId ? input.raw.get(bandCellId) : undefined;
    const bands: SVGElement[] = [];
    if (bandCell && bandCellId) {
      for (const edge of input.edges ?? []) {
        // Inside the ghost divider's zone on that side (#180): a plain click on it places one.
        const band = edgeBand(bandCell, edge.axis, edge.side, BAND_PX / k);
        // The edge's own segments, where they stand: a band follows a stepped side (#151).
        // A merged compartment touching the divider on both sides (#199): only its edge on this side.
        const merged = !!input.merged?.has(bandCellId);
        const own = input.segments.filter(
          (x) => x.dividerId === edge.id && (merged ? x.cells[1 - edge.side] === bandCellId : x.cells.includes(bandCellId)),
        );
        const line = own.length ? segmentLine(own[0]) : edge.axis === "x" ? (edge.side ? bandCell.x + bandCell.w : bandCell.x) : edge.side ? bandCell.y + bandCell.d : bandCell.y;
        const moving = (x: WallSegment) => x.dividerId === edge.id && (!edge.segments || edge.segments.includes(segmentKey(x.cells)));
        const press = (e: PointerEvent) => {
          if (e.button !== 0 || !editable()) return;
          capture(svg, e.pointerId);
          const whole = e.altKey;
          beginDrag(e, edge.axis, line, snapLines(edge.axis, line, (x) => (whole ? x.dividerId === edge.id : moving(x))));
          bandPress = bandCellId;
          events.edgeStart(bandCellId, edge, whole);
        };
        // A merged compartment's edge (#199) is a wall of its notch, inside its box: the band runs
        // along that edge's segments, not the box's side.
        const w = BAND_PX / k;
        const along = merged
          ? own.filter(moving).map(({ rect: r }) =>
              edge.axis === "x" ? { x: edge.side ? r.x - w : r.x + r.w, y: r.y, w, d: r.d } : { x: r.x, y: edge.side ? r.y - w : r.y + r.d, w: r.w, d: w },
            )
          : [band];
        // On a notched compartment's floor only (#152), never across a neighbour's part inside its box.
        for (const p of floorRects(bandCell).flatMap((f) => along.flatMap((b) => clip(b, f))).flatMap((r) => ex.pieces(r))) {
          const el = s("rect", {
            x: X(p.x + p.dx),
            y: Y(p.y + p.d + p.dy),
            width: p.w * k,
            height: p.d * k,
            class: `edge-band ${edge.axis}${edge.on ? " on" : ""}`,
            "data-cell": bandCellId,
            "data-edge": `${edge.axis}${edge.side}`,
          });
          el.addEventListener("pointerdown", press);
          bands.push(el);
        }
      }
    }

    // Tile ids; outlines (too large) go on top of the walls later.
    const outlines: SVGElement[] = [];
    for (const t of input.tiles) {
      const p = pieces.find((x) => x.t.id === t.id);
      if (!p) continue;
      const b = p.drawn;
      out.push(s("text", { x: b.r - TILE_ID_INSET, y: b.b - TILE_ID_INSET, "text-anchor": "end", class: "tile-id" }, t.id));
      if (!t.fits) {
        const o = box({ l: b.l + 1.5, t: b.t + 1.5, r: b.r - 1.5, b: b.b - 1.5 });
        outlines.push(s("rect", { ...o, fill: "none", stroke: ORANGE, "stroke-width": 3, class: "nohit" }));
      }
    }

    // Compartments: hit areas (they run on under the gap: it blocks nothing)
    for (const [id, c] of input.raw) {
      const sel = cellSelected(input.selection, id);
      for (const p of floorPieces(c)) {
        out.push(
          s("rect", {
            class: `cmp${sel ? " selected" : ""}`,
            x: X(p.x + p.dx),
            y: Y(p.y + p.d + p.dy),
            width: p.w * k,
            height: p.d * k,
            "data-cell": id,
          }),
        );
      }
    }

    // Split preview
    previewLayer.replaceChildren();
    out.push(previewLayer);
    if (input.preview) {
      const { cell: c, axis, centres } = input.preview;
      const vertical = axis === "x";
      for (const at of centres) {
        for (const p of lineParts(vertical, at, ...across(c, vertical))) {
          previewLayer.append(s("line", { ...lineAt(vertical, at, p.a, p.b, p.dx, p.dy), stroke: TEAL, "stroke-width": 2, "stroke-dasharray": "6 4", class: "nohit" }));
        }
      }
    }

    // Dividers; a seam divider has no line of its own (the gap and both tiles' walls show it).
    const overlays: SVGElement[] = [];
    const heightTags: SVGElement[] = [];
    const hits: SVGElement[] = [];
    /** From a seam's centreline to the centre of the wall on `side` of it (−1: left / front), px. */
    const wallPx = (vertical: boolean, side: -1 | 1) => (vertical ? side : -side) * (SEAM_GAP_PX / 2 + DIV_PX / 2);
    const nudge = <L extends { x1: number; x2: number; y1: number; y2: number }>(l: L, vertical: boolean, px: number): L =>
      vertical ? { ...l, x1: l.x1 + px, x2: l.x2 + px } : { ...l, y1: l.y1 + px, y2: l.y2 + px };
    const handles = (ps: { a: number; b: number; l: { x1: number; y1: number; x2: number; y2: number } }[]) => {
      if (!ps.length) return;
      const first = ps.reduce((p, q) => (q.a < p.a ? q : p));
      const last = ps.reduce((p, q) => (q.b > p.b ? q : p));
      for (const [hx, hy] of [[first.l.x1, first.l.y1], [last.l.x2, last.l.y2]]) {
        overlays.push(s("rect", { x: hx - HANDLE_PX / 2, y: hy - HANDLE_PX / 2, width: HANDLE_PX, height: HANDLE_PX, class: "handle" }));
      }
    };
    for (const v of input.dividers) {
      // Joined across crossings (#181), it is one wall with the one selected.
      const picked = input.selection?.kind === "divider" ? input.selection : null;
      /** A part of this divider selected (#181): only its segments are the wall selected. */
      const part = picked?.id === v.id ? picked.part : undefined;
      const sel = !!picked && ((picked.id === v.id && !part) || !!input.joined?.includes(v.id));
      const vertical = v.axis === "x";
      const c = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      const [a, b] = vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      const withLine = (p: { a: number; b: number; dx: number; dy: number }) => ({ ...p, l: lineAt(vertical, c, p.a, p.b, p.dx, p.dy) });
      /**
       * Where the wall stands on its line, along it: all of it, or on a stepped seam
       * divider (#152) its segments left in line (the seam's doubled walls), never
       * where a segment moved off and the seam runs through a floor.
       */
      const spans: [number, number][] =
        v.seam && v.pieces?.length
          ? wallPieces(v)
              .filter(({ axis, rect }) => axis === v.axis && Math.abs((vertical ? rect.x + rect.w / 2 : rect.y + rect.d / 2) - c) < 1e-6)
              .map(({ rect }) => across(rect, vertical))
          : [[a, b]];
      const parts = spans.flatMap(([p, q]) => lineParts(vertical, c, p, q)).map(withLine);
      /** A stepped wall (#151): its segment bands and the jogs between them, each a line on its centre. */
      const stepped = !v.seam && v.pieces?.length ? steppedLines(v.pieces, vertical, input!.wall) : undefined;
      /** A stepped seam divider (#152): its moved segments and jogs stand off the seam, single walls drawn like any other. */
      const offSeam = v.seam && v.pieces?.length ? steppedLines(v.pieces, vertical, input!.wall, c).filter((p) => p.off) : [];
      /** A seam divider's parts on one side of the seam (of `sp`: all of it), each on its tile's wall there. */
      const wallParts = (side: -1 | 1, sp: readonly [number, number][] = spans) =>
        sp
          .flatMap(([p, q]) => ex.pieces(vertical ? { x: side < 0 ? c - 0.01 : c, y: p, w: 0.01, d: q - p } : { x: p, y: side < 0 ? c - 0.01 : c, w: q - p, d: 0.01 }))
          .map((p) => withLine(vertical ? { a: p.y, b: p.y + p.d, dx: p.dx, dy: p.dy } : { a: p.x, b: p.x + p.w, dx: p.dx, dy: p.dy }))
          .map((p) => ({ ...p, l: nudge(p.l, vertical, wallPx(vertical, side)) }));
      // A press selects the whole wall, every time (#180); a drag that follows moves all of it.
      const press = (e: PointerEvent) => {
        if (e.button !== 0 || !editable()) return;
        e.stopPropagation();
        capture(svg, e.pointerId);
        events.select({ kind: "divider", id: v.id });
        beginDrag(e, v.axis, c, snapLines(v.axis, c, (x) => x.dividerId === v.id));
        const p = toMm(e);
        events.dragStart(v, p ? (vertical ? p.y : p.x) : NaN);
      };
      for (const { l } of offSeam) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
      // A seam along some parts of a wall cut at crossings (#188): the others are walls drawn like any other.
      if (v.seam && v.parts?.some((q) => !q.seam)) {
        const ps = v.parts;
        const unseamed = ps.flatMap((q, k): [number, number][] => (q.seam ? [] : [[k === 0 ? a : ps[k - 1].to, k === ps.length - 1 ? b : ps[k + 1].from]]));
        for (const { l } of unseamed.flatMap(([p, q]) => lineParts(vertical, c, p, q)).map(withLine)) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
      }
      for (const { l } of stepped ?? [...parts, ...offSeam]) {
        if (!v.seam) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
        const hit = s("line", { ...l, class: `dv-hit ${v.axis}`, "data-div": v.id });
        hit.addEventListener("pointerdown", press);
        hits.push(hit);
      }
      // A wall the selected compartment's Size row moves (#134): teal, its band drawn with the compartments.
      for (const m of input.resize?.moving.filter((m) => m.id === v.id) ?? []) {
        // Moved segments (#173): those alone, where they stand.
        const lines = m.segments
          ? input.segments.filter((x) => x.dividerId === v.id && m.segments!.includes(segmentKey(x.cells))).flatMap(segmentLines)
          : (stepped ?? parts).map((p) => p.l);
        for (const l of lines) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit moving" }));
      }
      const joinedHere = input.joinedSegments?.filter((x) => x.dividerId === v.id) ?? [];
      if (part || joinedHere.length) {
        // A part of a wall cut at a crossing (#181), or one joined to it: its segments teal, handles on its ends.
        const ps = input.segments
          .filter((x) => x.dividerId === v.id && (part?.includes(segmentKey(x.cells)) || joinedHere.some((j) => segmentKey(j.cells) === segmentKey(x.cells))))
          .flatMap((x) => lineParts(vertical, segmentLine(x), x.from, x.to).map((q) => ({ a: q.a, b: q.b, l: lineAt(vertical, segmentLine(x), q.a, q.b, q.dx, q.dy) })));
        for (const { l } of ps) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit part" }));
        handles(ps);
      }
      if (sel) {
        // Teal, with square handles on its two ends. A seam divider: along the gap's centre; apart, on each tile's wall.
        const lines = !v.seam ? [stepped ?? parts] : split ? [wallParts(-1), wallParts(1)] : [parts];
        for (const ps of lines) {
          if (v.seam) for (const { l } of ps) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit" }));
          handles(ps);
        }
        // A stepped seam divider's pieces off the seam (#152), teal too.
        for (const { l } of offSeam) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit" }));
      }
      /** Its middle as built: a stepped wall's notch sits there (#152), as the generator cuts it. */
      const mid = notchCentre(v);
      /** Across the wall at a point along it: its line, or on a stepped wall the segment there. */
      const lineAtAlong = (along: number) => {
        const piece = wallPieces(v).find(({ axis, rect }) => axis === v.axis && across(rect, vertical)[0] <= along && along <= across(rect, vertical)[1]);
        return piece ? (vertical ? piece.rect.x + piece.rect.w / 2 : piece.rect.y + piece.rect.d / 2) : c;
      };
      /** Plan px of a drawer point, through the tile holding it. */
      const at = (along: number, side = 0) => {
        const cc = lineAtAlong(along);
        const [x, y] = vertical ? [cc + side * 0.005, along] : [along, cc + side * 0.005];
        const [dx, dy] = ex.offsetAt(x, y);
        return vertical ? { x: X(cc + dx), y: Y(along + dy) } : { x: X(along + dx), y: Y(cc + dy) };
      };
      // Each part of a wall cut at a crossing with settings of its own (#188): its notch and height, centred on it.
      const marks = v.parts
        ? v.parts.map((q) => ({ at: (q.from + q.to) / 2, notchAt: q.notchAt ?? (q.from + q.to) / 2, notch: q.effectiveNotch, seam: q.seam, height: q.height === undefined ? undefined : q.effectiveHeight }))
        : [{ at: mid, notchAt: mid, notch: v.effectiveNotch, seam: v.seam, height: v.height === undefined ? undefined : v.effectiveHeight }];
      for (const mark of marks) {
        if (mark.notch) {
          // The notch section of the wall, light grey; a seam divider's on both tiles' walls.
          const n = mark.notch.width * k;
          for (const side of mark.seam ? ([-1, 1] as const) : ([0] as const)) {
            const m = at(mark.notchAt, side);
            const off = side ? wallPx(vertical, side) : 0;
            const r = vertical ? { x: m.x + off - DIV_PX / 2, y: m.y - n / 2, width: DIV_PX, height: n } : { x: m.x - n / 2, y: m.y + off - DIV_PX / 2, width: n, height: DIV_PX };
            overlays.push(s("rect", { ...r, fill: sel ? NOTCH_SEL : NOTCH, class: "nohit" }));
            const ring = { x: r.x - RING_GAP, y: r.y - RING_GAP, width: r.width + 2 * RING_GAP, height: r.height + 2 * RING_GAP };
            hiMarks.notch.push(s("rect", { ...r, fill: TEAL }), s("rect", { ...ring, rx: RING_GAP, fill: "none", stroke: TEAL, "stroke-width": RING_PX }));
          }
        }
        if (mark.height !== undefined) {
          // Bare "H40": above a left-to-right divider, right of a front-to-back one; clear of the line and the notch.
          const m = at(mark.at);
          const pos = vertical ? { x: m.x + DIV_PX / 2 + 4.5, y: m.y, "text-anchor": "start" } : { x: m.x, y: m.y - 11, "text-anchor": "middle" };
          const tag = s("text", { ...pos, class: "hlbl" }, s("tspan", { class: "hlbl-h" }, "H"), s("tspan", { class: "hlbl-v" }, mm(mark.height)));
          heightTags.push(tag);
          hiMarks.height.push(tag.cloneNode(true) as SVGElement);
        }
      }
    }

    // The seam gaps, white over everything below; then each tile's wall, same weight as the dividers.
    for (const p of pieces) {
      for (const g of p.strips) {
        out.push(s("rect", { ...box(g), fill: "#fff", class: "nohit" }));
        hiMarks.seam.push(s("rect", { ...box(g), fill: TEAL }));
      }
    }
    for (const p of pieces) out.push(s("path", { d: p.wall, fill: "none", stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
    // The drawer's walls answer a click (#180): they can't be picked, and say where they're set.
    // Only the drawer's outer sides, never a tile's wall along a seam (#180).
    const drawerHits = pieces.flatMap((p) => outerWallLines(p.drawn, p.t.outer, DIV_PX).map((l) => s("line", { ...l, class: "drawer-hit", "data-drawer-wall": "" })));
    // Forced floor seams: open edges; assembled, a tick across the gap at each end.
    for (const f of input.forcedSeams) {
      const vertical = f.axis === "x";
      for (const q of lineParts(vertical, f.position, ...f.span)) {
        hiMarks.forced.push(s("line", { ...lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": SEAM_GAP_PX }));
      }
      if (split) continue;
      for (const l of forcedTicks(f, input.size, X, Y, DIV_PX, input.forcedSeams)) {
        out.push(s("line", { ...l, stroke: INK, "stroke-width": DIV_PX, class: "nohit" }));
        hiMarks.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX }));
      }
    }
    // The selected compartment (or printed piece) teal over its walls, exactly on them (#139); the piece hovered in the strip dashed.
    const walls = input.dividers.filter((v) => !v.seam);
    outlinesOf = (rect) => wallOutlines(rect, pieces.map((p) => p.t), walls, X, Y, { radius: r, stroke: DIV_PX });
    if (input.selection?.kind === "cell") {
      const ids = selectedCells(input.selection);
      const cells = ids.map((id) => input!.raw.get(id)).filter((c): c is NonNullable<typeof c> => !!c);
      const shown = ids.map((id) => input!.compartments.find((c) => c.id === id)).filter((c): c is Compartment => !!c);
      // Notched (#152), or bounded by a moved segment (#173): the walls round it aren't the dividers' boxes.
      // Shift-clicked ones (#182) may lie apart: each group outlined on its own.
      if (input.selection.cells || shown.some((c) => outlinedByFloor(c, input!.segments))) {
        // The outline of its floor, the walls inside a piece filled, so only its outer walls show.
        const region = fillGaps(shown.flatMap((c) => floorRects(c)), pieceGap(input.wall, input.tileGap));
        out.push(...regionOutline(region, { class: "nohit sel-outline" }));
      } else if (cells.length) {
        const x0 = Math.min(...cells.map((c) => c.x));
        const y0 = Math.min(...cells.map((c) => c.y));
        const rect = { x: x0, y: y0, w: Math.max(...cells.map((c) => c.x + c.w)) - x0, d: Math.max(...cells.map((c) => c.y + c.d)) - y0 };
        for (const d of outlinesOf(rect)) out.push(s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, class: "nohit sel-outline" }));
      }
    }
    out.push(hoverLayer);
    paintHover();
    // The in-line snap's guide (#180): dashed, right across the insert.
    if (guide) {
      const vertical = guide.axis === "x";
      for (const q of lineParts(vertical, guide.at, 0, vertical ? d : w)) {
        overlays.push(s("line", { ...lineAt(vertical, guide.at, q.a, q.b, q.dx, q.dy), stroke: TEAL, "stroke-width": 1.5, "stroke-dasharray": "6 4", class: "nohit snap-guide" }));
      }
    }
    out.push(...drawerHits, ...outlines, ...overlays, ...heightTags, ...bands, ...hits, ...crossingMarks());

    // Compartment sizes
    labelEls.clear();
    for (const c of input.compartments) {
      const raw = input.raw.get(c.id);
      const sel = cellSelected(input.selection, c.id);
      // A notched compartment (#152): a range along the axis a moved segment notches, in its largest part.
      const [tw, td] = sizeTexts(floorRects(c), notchAxes(input.segments, c.id, input.merged));
      const text = `${tw} × ${td}`;
      const m = mainPart(c);
      const [dx, dy] = ex.offsetAt(m.x + m.w / 2, m.y + m.d / 2);
      const cx = X(m.x + m.w / 2 + dx);
      const cy = Y(m.y + m.d / 2 + dy);
      const fits = m.w * k > text.length * 6.6 + 8 && m.d * k > 18;
      const shrunk = isShrunk(c, raw);
      const g = s("g", { class: `lbl${fits || sel ? "" : " small"}${sel ? " sel" : ""}`, "data-cell": c.id });
      g.append(s("text", { x: cx, y: cy }, text));
      if (shrunk) {
        const tw = text.length * 6.1;
        const underline = s("line", { x1: cx - tw / 2, x2: cx + tw / 2, y1: cy + 8, y2: cy + 8, class: "dotted" });
        g.append(underline);
        g.append(s("title", {}, `${mm(raw!.w)} × ${mm(raw!.d)} before the seam wall`));
        g.classList.add("shrunk");
        hiMarks.shrunk.push(s("g", { class: "lbl" }, s("text", { x: cx, y: cy }, text), underline.cloneNode()));
      }
      out.push(g);
      labelEls.set(c.id, g);
    }

    out.push(...strips(w, d));
    out.push(hiLayer, ghostLayer);
    // A crossing mark with focus is replaced: the new one in its place takes it (a flip may rename it).
    const had = document.activeElement ? focusedCrossing.get(document.activeElement) : undefined;
    svg.replaceChildren(...out);
    if (had) {
      const at = crossingAt(input.crossings ?? [], had.x, had.y);
      if (at) (svg.querySelector(`[data-crossing="${at.key}"]`) as SVGElement | null)?.focus();
    }
    paintHighlight();
    updatePlacing();
  }

  /**
   * A mark on each crossing (#181), over the walls so a click lands on it: a
   * white square with an ink border, a bar past it along each wall running
   * through (— left to right, | front to back, + both). The same whatever is
   * selected. A click (or Enter / Space) cycles it.
   */
  function crossingMarks(): SVGElement[] {
    const u = Math.max(k, CROSSING_MIN_K);
    const m = CROSSING_MM;
    const sq = m.square * u;
    const len = m.bar * u;
    const bw = m.barWidth * u;
    return (input?.crossings ?? []).map((c) => {
      const [dx, dy] = frame!.exploded.offsetAt(c.x, c.y);
      const cx = X(c.x + dx);
      const cy = Y(c.y + dy);
      const label = crossingLabel(c);
      const g = s(
        "g",
        { class: `crossing ${c.state}`, "data-crossing": c.key, tabindex: editable() ? 0 : -1, role: "button", "aria-label": label, transform: `translate(${cx} ${cy})` },
        s("title", {}, label),
        s("rect", { class: "ring", x: -sq / 2, y: -sq / 2, width: sq, height: sq, rx: m.radius * u, fill: "#fff", stroke: INK, "stroke-width": m.border * u }),
      );
      if (c.state !== "y") g.append(s("rect", { x: -bw / 2, y: -len / 2, width: bw, height: len, fill: INK, class: "bar v" }));
      if (c.state !== "x") g.append(s("rect", { x: -len / 2, y: -bw / 2, width: len, height: bw, fill: INK, class: "bar h" }));
      g.addEventListener("keydown", (e) => {
        if ((e.key !== "Enter" && e.key !== " ") || !editable()) return;
        e.preventDefault();
        events.crossing(c.key);
      });
      focusedCrossing.set(g, { x: c.x, y: c.y });
      return g;
    });
  }

  /** The highlighted kind's marks, teal over a veil on everything else. */
  function paintHighlight() {
    hiLayer.replaceChildren();
    if (!hi || !frame) return;
    hiLayer.append(s("rect", { x: 0, y: 0, width: frame.width, height: frame.height, fill: "#fff", opacity: VEIL_OPACITY }), ...hiMarks[hi]);
  }

  /** Ruler strips along the front and left edges (following the outer tiles), FRONT and the sizes in them. */
  function strips(w: number, d: number): SVGElement[] {
    const b = frame!.exploded.bounds;
    const L = X(b.x0);
    const R = X(b.x1);
    const F = Y(b.y0);
    const B = Y(b.y1);
    const near = STRIP_GAP;
    const far = STRIP_GAP + STRIP_PX;
    const mid = (near + far) / 2;
    const left = L - mid;
    return [
      s("rect", { x: L, y: F + near, width: R - L, height: STRIP_PX, class: "strip" }),
      s("rect", { x: L - far, y: B, width: STRIP_PX, height: F - B, class: "strip" }),
      s("rect", { x: L - far, y: F + near, width: STRIP_PX, height: STRIP_PX, class: "strip-corner" }),
      s("text", { x: L + 10, y: F + mid, class: "strip-t front" }, "FRONT"),
      s("text", { x: R - 10, y: F + mid, class: "strip-t", "text-anchor": "end" }, `${mm(w)} mm`),
      s("text", { x: left, y: (B + F) / 2, class: "strip-t", "text-anchor": "middle", transform: `rotate(-90 ${left} ${(B + F) / 2})` }, `${mm(d)} mm`),
    ];
  }

  /** Where the pointer puts placing: on the selected compartment only, at rest at Top, never over a divider. */
  function updatePlacing() {
    const was = placing;
    placing = null;
    const sel = input?.selection;
    const p = lastPointer;
    if (input && sel?.kind === "cell" && !sel.cells && p && editable() && !overDivider) {
      // A merged compartment (#182) by its cell under the pointer: a divider goes across that one (#199).
      const parts = input.mergedParts?.get(sel.id);
      const under = parts?.find((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.d);
      const c = parts ? under : input.raw.get(sel.id);
      const part = under && { part: under.id };
      if (c && onFloor(c, p.x, p.y)) {
        const zone = edgeZone(c, p);
        if (zone) {
          const axis: Axis = flip ? (zone.axis === "x" ? "y" : "x") : zone.axis;
          const snaps = input.dividers.filter((v) => v.axis === axis).map((v) => (axis === "x" ? v.x + v.w / 2 : v.y + v.d / 2));
          let g = placeGhost(c, axis, axis === "x" ? p.x : p.y, snaps, input.wall);
          // Across a merged compartment's cell (#199): refused where neither side keeps it whole.
          const apart = !!under && g.ok && !splitsMemo(under.id, axis, g.u);
          if (apart) g = { ...g, ok: false };
          placing = { cellId: sel.id, ...part, cell: c, pointer: p, ghost: { axis, side: zone.side, g, ...(apart && { apart }) } };
        } else if (inMiddle(c, p)) placing = { cellId: sel.id, ...part, cell: c, pointer: p, ghost: null };
      }
    }
    if (was || placing) drawPlacing();
  }

  function drawPlacing() {
    ghostLayer.replaceChildren();
    const gh = placing?.ghost;
    svg.classList.toggle("placing", !!gh);
    svg.classList.toggle("refused", !!gh && !gh.g.ok);
    previewLayer.style.display = gh ? "none" : "";
    for (const [id, el] of labelEls) el.classList.toggle("off", !!gh && id === placing!.cellId);
    if (!input || !frame || !placing) return;
    const ex = frame.exploded;
    const { cell: c, pointer: p } = placing;
    const z = zoneDepths(c);
    // The four edge zones, corner squares left out.
    const zones: Record<EdgeSide, Rect> = {
      back: { x: c.x + z.x, y: c.y + c.d - z.y, w: c.w - 2 * z.x, d: z.y },
      front: { x: c.x + z.x, y: c.y, w: c.w - 2 * z.x, d: z.y },
      left: { x: c.x, y: c.y + z.y, w: z.x, d: c.d - 2 * z.y },
      right: { x: c.x + c.w - z.x, y: c.y + z.y, w: z.x, d: c.d - 2 * z.y },
    };
    const band = (r: Rect, fill: string) => {
      for (const q of ex.pieces(r)) ghostLayer.append(s("rect", { x: X(q.x + q.dx), y: Y(q.y + q.d + q.dy), width: q.w * k, height: q.d * k, fill }));
    };

    if (!gh) {
      // The hint: every zone faint, and a stub on each wall where a divider from it would land.
      for (const r of Object.values(zones)) band(r, ZONE_HINT);
      /** A stub from the wall point (x, y) mm, pointing into the compartment along (ux, uy). */
      const stub = (x: number, y: number, ux: number, uy: number, depth: number) => {
        const [dx, dy] = ex.offsetAt(x + ux * NUDGE_MM, y + uy * NUDGE_MM);
        const len = Math.min(STUB_PX, depth * k);
        const x1 = X(x + dx);
        const y1 = Y(y + dy);
        ghostLayer.append(s("line", { x1, y1, x2: x1 + ux * len, y2: y1 - uy * len, stroke: TEAL, "stroke-width": DIV_PX, opacity: 0.6 }));
      };
      stub(p.x, c.y + c.d, 0, -1, z.y);
      stub(p.x, c.y, 0, 1, z.y);
      stub(c.x, p.y, 1, 0, z.x);
      stub(c.x + c.w, p.y, -1, 0, z.x);
      return;
    }

    const { axis, side, g } = gh;
    const vertical = axis === "x";
    const col = g.ok ? TEAL : ORANGE;
    band(zones[side], g.ok ? ZONE_ON : ZONE_BAD);
    // A parallel divider it lines up with glows.
    for (const v of input.dividers) {
      if (v.axis !== axis || Math.abs((vertical ? v.x + v.w / 2 : v.y + v.d / 2) - g.centre) > 1e-6) continue;
      const [a, b] = vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
      for (const q of lineParts(vertical, g.centre, a, b)) {
        ghostLayer.append(s("line", { ...lineAt(vertical, g.centre, q.a, q.b, q.dx, q.dy), stroke: ALIGN_GLOW, "stroke-width": ALIGN_PX, "stroke-linecap": "round" }));
      }
    }
    for (const q of lineParts(vertical, g.centre, ...across(c, vertical))) {
      ghostLayer.append(s("line", { ...lineAt(vertical, g.centre, q.a, q.b, q.dx, q.dy), stroke: col, "stroke-width": DIV_PX }));
    }
    // The two sizes either side of the line: left | right at the compartment's
    // vertical middle, or back over front at its horizontal middle.
    const mid = vertical ? c.y + c.d / 2 : c.x + c.w / 2;
    /** Plan px beside the line on side `sd` (−1: left / front), through the tile there. */
    const beside = (sd: -1 | 1) => {
      const [x, y] = vertical ? [g.centre + sd * NUDGE_MM, mid] : [mid, g.centre + sd * NUDGE_MM];
      const [dx, dy] = ex.offsetAt(x, y);
      const at = { x: X(x + dx), y: Y(y + dy) };
      return vertical
        ? { x: at.x + sd * SIZE_GAP_X, y: at.y, "text-anchor": sd < 0 ? "end" : "start" }
        : { x: at.x, y: at.y - sd * SIZE_GAP_Y, "text-anchor": "middle" };
    };
    if (g.ok) {
      ghostLayer.append(s("text", { ...beside(-1), class: "ghost-size" }, mm(g.parts[0])), s("text", { ...beside(1), class: "ghost-size" }, mm(g.parts[1])));
    } else {
      ghostLayer.append(s("text", { ...beside(g.parts[1] >= g.parts[0] ? 1 : -1), class: "ghost-size bad" }, gh.apart ? SPLITS_MERGE : "Too close to a wall"));
    }
  }

  // ---- interaction -------------------------------------------------------- //

  /**
   * mm moved since the drag started, and whether it lined up with another wall:
   * 0 until the press has travelled DRAG_MM (a click selects only).
   */
  const dragDelta = (e: PointerEvent) => {
    if (!drag) return { delta: 0, snapped: false };
    const px = (drag.axis === "x" ? 1 : -1) * ((drag.axis === "x" ? e.clientX : e.clientY) - drag.start);
    if (Math.abs(px) >= DRAG_MM * k) drag.moved = true;
    if (!drag.moved) return { delta: 0, snapped: false };
    const out = inlineSnap(drag.line, px / k, drag.snaps);
    guide = out.snapped ? { axis: drag.axis, at: drag.line + out.delta } : null;
    return out;
  };
  svg.addEventListener("pointermove", (e) => {
    if (drag) {
      const { delta, snapped } = dragDelta(e);
      events.drag(delta, false, snapped);
      return;
    }
    if (!editable()) return;
    lastPointer = toMm(e);
    overDivider = !!(e.target as Element).closest("[data-div], [data-crossing]");
    flip = e.altKey;
    updatePlacing();
  });
  svg.addEventListener("pointerleave", () => {
    lastPointer = null;
    updatePlacing();
  });
  const end = (e: PointerEvent) => {
    if (!drag) return;
    const { delta, snapped } = dragDelta(e);
    const moved = drag.moved;
    drag = null;
    const hadGuide = !!guide;
    guide = null;
    const band = bandPress;
    bandPress = null;
    events.drag(delta, true, snapped);
    if (hadGuide) draw();
    // The press captured the pointer, so its click lands on the plan itself: never let it
    // clear the selection. A band press that never travelled is a click on its compartment:
    // it places the ghost divider showing there, as a click anywhere else in it does.
    justDragged = true;
    if (band && !moved && e.type === "pointerup" && e.shiftKey) {
      // Shift-click on the band: the compartment's own Shift-click (#182).
      const sel = input?.selection ?? null;
      if (sel?.kind === "cell") events.select(toggleCell(sel, band));
    } else if (band && !moved && e.type === "pointerup") {
      const gh = placing?.cellId === band ? placing.ghost : null;
      if (gh?.g.ok) events.place(placing!.part ?? band, gh.axis, gh.g.u);
    }
  };
  // A drag released off the plan gets no click: the next press starts clean.
  svg.addEventListener("pointerdown", () => (justDragged = false), true);
  svg.addEventListener("pointerup", end);
  svg.addEventListener("pointercancel", end);
  svg.addEventListener("click", (e) => {
    // A drag ends with a click on the svg; it must not change the selection.
    if (justDragged) {
      justDragged = false;
      return;
    }
    if (!editable()) return;
    const target = e.target as Element;
    const crossing = target.closest("[data-crossing]")?.getAttribute("data-crossing");
    if (crossing) return events.crossing(crossing);
    if (target.closest("[data-div]")) return;
    if (target.closest("[data-drawer-wall]")) return events.outerWall();
    const cellId = target.closest("[data-cell]")?.getAttribute("data-cell");
    if (!cellId) return events.select(null);
    // Shift-click adds a compartment to those selected, or takes it out (#182), even
    // where a plain click would place a divider.
    const sel = input?.selection ?? null;
    if (e.shiftKey && sel?.kind === "cell") return events.select(toggleCell(sel, cellId));
    // On the selected compartment with a ghost: place it (if it may go there).
    const gh = placing?.cellId === cellId ? placing.ghost : null;
    if (gh) {
      if (gh.g.ok) events.place(placing!.part ?? cellId, gh.axis, gh.g.u);
      return;
    }
    events.select({ kind: "cell", id: cellId });
  });
  // Alt flips the ghost divider's axis; Shift is for selecting several compartments (#182).
  const onAlt = (e: KeyboardEvent) => {
    if (e.key !== "Alt" || flip === e.altKey) return;
    flip = e.altKey;
    if (placing) updatePlacing();
  };
  document.addEventListener("keydown", onAlt);
  document.addEventListener("keyup", onAlt);

  return {
    /** Show nothing (a design with no layout to draw). */
    clear() {
      input = undefined;
      placing = null;
      svg.replaceChildren();
      onMarks([]);
    },
    render(next: PlanInput) {
      input = next;
      draw();
      onMarks(planMarks(next));
    },
    /** Outline the printed piece hovered in the strip on its walls (null: none). Drawing only. */
    setHover(rect: (Rect & { region?: readonly Rect[] }) | null) {
      hover = rect;
      paintHover();
    },
    /** Light one legend kind's marks (null: none). Drawing only: no state, no undo. */
    setHighlight(kind: MarkKind | null) {
      hi = kind;
      paintHighlight();
    },
    /** Where the view puts the plan. Redraws only when its geometry or editability changes. */
    setFrame(next: PlanFrame) {
      const was = frame;
      frame = next;
      const same =
        was &&
        was.width === next.width &&
        was.height === next.height &&
        was.k === next.k &&
        was.ox === next.ox &&
        was.oy === next.oy &&
        was.exploded === next.exploded &&
        was.editable === next.editable;
      if (!same) {
        draw();
      } else if (was.labelOpacity !== next.labelOpacity) svg.style.setProperty("--lbl", String(next.labelOpacity));
    },
  };
}
