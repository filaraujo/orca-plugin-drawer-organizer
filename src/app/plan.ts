// 2D top view of the tray, the view's lower layer, drawn in plan px (front at
// the bottom; at Top, plan px are screen px). Tap and drag only (#202):
// - a tap selects what is under it: a compartment, a divider or a gap (hatched,
//   nothing printed). Seams never drag (#214); a tap on a seam's line selects it
//   where Join or Merge applies (#224), with a teal hover, and does nothing on any
//   other seam (an auto seam is drawn like any other; dashed only through one
//   compartment's floor). A tap on empty space clears the selection. Walls have
//   wide hit zones, wider still under a finger
// - a divider drags as a whole, whatever is selected, and a selected
//   compartment's printed piece shows a grip on each of its four walls: dragged,
//   that wall pushes or pulls only the pieces it touches (#214); a tap on a grip
//   over a tappable seam selects the seam (#224). Drags snap to
//   in-line walls within 4 mm (a dashed guide), a dark tag shows the line, and
//   start once the press has travelled 2.5 mm, so a plain tap only selects
// - every tile its own piece: a white gap along each seam, each tile walled
//   all round except along a forced floor seam (ticks mark its ends); tile
//   ids; compartments in their colours (one per printed piece, #123), the same on every tile one spans
//   (no tile tints, #100), grey finger notches, bare "H40" custom heights, ruler
//   strips on the front and left edges
// - exploded, the pieces slide apart and everything on a tile moves with it
// - read-only unless the view is at rest at Top (`editable`)
// - reports which legend marks it draws; one kind can be highlighted (teal, the rest veiled)
import { segmentKey, type Axis, type Compartment, type GeneratedDivider, type Rect, type WallSegment } from "../core/index.js";
import { capture, s } from "./dom.js";
import { mm } from "./format.js";
import { isShrunk, planMarks, type MarkKind } from "./legend.js";
import type { CellColor } from "./cellcolors.js";
import { INK, TEAL } from "./modelface.js";
import type { Exploded, ExplodedTile } from "./pieces.js";
import { floorRects, mainPart, notchAxes, notchCentre, outlineEdges, outlinedByFloor, fillGaps, pieceGap, sizeTexts, wallPieces } from "./floorshape.js";
import { DRAG_MM, inlineSnap } from "./wallpick.js";
import { labelHalf, labelSpot } from "./labelspot.js";
import { tagSlide } from "./tagclear.js";
import { SEAM_GAP_PX, forcedTicks, outerWallLines, roundRect, tilePiece, wallOutlines, type Box, type ForcedSeam } from "./tileshape.js";

/**
 * What a tap picked (#202): a compartment, a wall (`divider`: a divider or a
 * seam, told apart by its tile seam), a gap (an empty compartment) or a forced
 * floor seam (`forced`, `id` its index among the forced seams). `piece`: a
 * printed piece's compartments, all selected. A divider is selected whole,
 * unless it is cut at a crossing: then `part` is the part tapped, its segments' keys. A seam
 * parting more than two pieces (#259): `stretch` is the stretch tapped between two of them, its segments' keys.
 */
export type Selection = { kind: "cell" | "divider" | "gap" | "forced"; id: string; piece?: readonly string[]; part?: readonly string[]; stretch?: readonly string[] } | null;

/** The compartments a selection holds: a piece's, or the one. */
export const selectedCells = (sel: Selection): readonly string[] => (sel?.kind === "cell" ? (sel.piece ?? [sel.id]) : []);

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
  /** Where a stepped tile seam runs through a floor (#242): no wall either side, dashed like a forced seam, never picked. */
  floorSeams?: ForcedSeam[];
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
  /** Dividers joined to the selected one across crossings (#181): one wall, teal with it. */
  joined?: readonly string[];
  /** Parts of other walls cut at crossings joined to the selected part (#181), their segments: teal with it. */
  joinedSegments?: readonly WallSegment[];
  /** Merged compartments (#182), by id. */
  merged?: ReadonlySet<string>;
  /** Gaps (#202): empty compartments as laid out, hatched, nothing printed in them. */
  gaps?: readonly (Rect & { id: string })[];
  /**
   * The selected compartment's printed piece's walls (#214), each a grip: its line (mm) across `axis`,
   * from `a` to `b` along it, placed by `probe` (just inside the piece). `on`: the wall its Size row moves, teal.
   */
  pieceWalls?: readonly { axis: Axis; line: number; probe: number; a: number; b: number; on?: boolean }[];
  /**
   * The seams a tap on their line selects (#224), where Join or Merge applies: by divider id, the
   * accessible name of its line ("Select seam A | B"), or of each stretch of it a tap selects (#259).
   * Any other seam's line is inert (#214).
   */
  seamTaps?: ReadonlyMap<string, readonly SeamTapTarget[]>;
}

/** What a tap on a seam's line selects (#224): all of it, or (#259) its `stretch` between two pieces, its segments' keys. */
export interface SeamTapTarget {
  label: string;
  stretch?: readonly string[];
}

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
  /** A printed piece's wall grip pressed (#214), by its index in `pieceWalls`; `drag` calls follow. */
  pieceWallStart(index: number): void;
  /**
   * The wall moved `deltaMm` along its axis since the drag started;
   * `snapped`: lined up with another wall, exactly, so not snapped to 0.5 mm.
   */
  drag(deltaMm: number, done: boolean, snapped?: boolean): void;
  /** A click on the drawer's own wall: it can't be picked here (#180). */
  outerWall(): void;
}

/**
 * A compartment's size label (#244): its text, the floor part it labels (the largest) and its centre
 * there, mm, at `k` px per mm, clear of the dashed floor seams through it. The plan draws it here; the
 * scenario check (test/scenarios.test.ts) places it the same way.
 */
export function sizeLabelAt(
  c: Compartment,
  input: Pick<PlanInput, "segments" | "merged" | "forcedSeams" | "floorSeams">,
  k: number,
): { text: string; part: Rect; at: { x: number; y: number } } {
  // A notched compartment (#152): a range along the axis a moved segment notches, in its largest part.
  const [tw, td] = sizeTexts(floorRects(c), notchAxes(input.segments, c.id, input.merged));
  const text = `${tw} × ${td}`;
  const part = mainPart(c);
  return { text, part, at: labelSpot(part, [...input.forcedSeams, ...(input.floorSeams ?? [])], labelHalf(text, k)) };
}

const ORANGE = "#C2410C";
/** Dividers and walls, px. */
const DIV_PX = 3;
/** Tile ids: end and baseline this far in from the tile's right and front edges, px (the 3D model's ids match). */
export const TILE_ID_INSET = DIV_PX + 8;
/** A wall's hit zone (#202): at least this wide, px, and about 9 mm on the plan. */
const HIT_PX = 20;
const HIT_MM = 9;
/** A tappable seam's hit zone under a finger (#224): at least this wide, px. */
const SEAM_TOUCH_PX = 36;
/** The live position tag while a wall drags (#202), px. */
const TAG_H = 22;
/** Finger notch section of a divider; on a selected divider. */
const NOTCH = "#C3C9D0";
const NOTCH_SEL = "#9CCFC9";
/** A notched compartment's selection outline: this far inside its walls' centre, mm, so a line on a seam stays on its own tile. */
const OUTLINE_IN = 0.02;
/** Selected divider's end handles, px. */
const HANDLE_PX = 8;
/** Ruler strips (plan front and left edges; the model's height in 3D): gap from the edge and thickness, px. */
export const STRIP_GAP = 10;
export const STRIP_PX = 22;

/**
 * A gap's area on the plan (#202): its floor out to the seams' lines round it,
 * and to the drawer's edge where it meets the drawer's wall.
 */
export function gapBox(g: Rect, size: { w: number; d: number }, wall: number): Rect {
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const x0 = near(g.x, wall) ? 0 : g.x - wall / 2;
  const y0 = near(g.y, wall) ? 0 : g.y - wall / 2;
  const x1 = near(g.x + g.w, size.w - wall) ? size.w : g.x + g.w + wall / 2;
  const y1 = near(g.y + g.d, size.d - wall) ? size.d : g.y + g.d + wall / 2;
  return { x: x0, y: y0, w: x1 - x0, d: y1 - y0 };
}

/** Elements that are the drawer: dragging on them edits, never orbits. */
export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], [data-drawer-wall], [data-gap], [data-forced]";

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
  /**
   * A wall or edge being dragged: where the press started (px), its line now (mm), and the lines it may snap to.
   * `tap`: run when it ends without moving (#224), a grip over a tappable seam selecting that seam.
   */
  let drag: { start: number; axis: Axis; moved: boolean; line: number; snaps: number[]; tap?: () => void } | null = null;
  /** A press on a tappable seam's line (#224): where it started (px); released close by, it selects the seam. */
  let seamPress: { x: number; y: number; sel: Selection } | null = null;
  /** The dashed guide of an in-line snap, while a drag holds it. */
  let guide: { axis: Axis; at: number } | null = null;
  let justDragged = false;
  /** Called after each draw: the action bar follows the selection on screen (#202). */
  let afterDraw: (() => void) | null = null;
  /** A seam picked from the keyboard (#222): focused once it's drawn selected. */
  let focusSeam: string | null = null;
  function refocusSeam() {
    if (!focusSeam) return;
    const el = svg.querySelector<SVGElement>(`.seam-anchor[data-seam="${focusSeam}"]`);
    if (!el) return;
    focusSeam = null;
    el.focus({ preventScroll: true });
  }
  /** Where the dragged wall stands now (mm), for its tag (#202). */
  let dragAt: number | null = null;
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

  /** Draws so far: a release redraws only if its drag event drew nothing. */
  let draws = 0;
  function draw() {
    draws++;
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
    const pieces = (ex.tiles.length ? ex.tiles : [whole]).map((t) => ({ t, ...tilePiece(t, [...input!.forcedSeams, ...(input!.floorSeams ?? [])], X, Y, { radius: r, stroke: DIV_PX }) }));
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

    // Gaps (#202): nothing printed, hatched grey, out to the seams' lines and the drawer's edge.
    const gapEls: SVGElement[] = [];
    if (input.gaps?.length) {
      const t = input.wall;
      out.push(
        s(
          "defs",
          {},
          s(
            "pattern",
            { id: "gap-hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" },
            s("rect", { width: 8, height: 8, fill: "#F4F5F7" }),
            s("rect", { width: 1.3, height: 8, fill: "#C3C9D1" }),
          ),
        ),
      );
      for (const g of input.gaps) {
        const r = gapBox(g, input.size, t);
        const el = s("rect", { x: X(r.x), y: Y(r.y + r.d), width: r.w * k, height: r.d * k, fill: "url(#gap-hatch)", class: "gap", "data-gap": g.id });
        gapEls.push(el);
        if (r.w * k > 110 && r.d * k > 30) {
          gapEls.push(s("text", { x: X(r.x + r.w / 2), y: Y(r.y + r.d / 2) + 4, class: "gap-t" }, `Empty · ${mm(g.w)} × ${mm(g.d)}`));
        }
      }
    }

    // Tile ids; outlines (too large) go on top of the walls later.
    const outlines: SVGElement[] = [];
    /** The tile ids drawn, px, for the height tags to keep off (#242). */
    const tileIdBoxes: Box[] = [];
    for (const t of input.tiles) {
      const p = pieces.find((x) => x.t.id === t.id);
      if (!p) continue;
      const b = p.drawn;
      out.push(s("text", { x: b.r - TILE_ID_INSET, y: b.b - TILE_ID_INSET, "text-anchor": "end", class: "tile-id" }, t.id));
      tileIdBoxes.push({ l: b.r - TILE_ID_INSET - t.id.length * 6.5, r: b.r - TILE_ID_INSET, t: b.b - TILE_ID_INSET - 9, b: b.b - TILE_ID_INSET + 2 });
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

    out.push(...gapEls);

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

    // Compartment sizes, placed before the walls so their height tags keep off them (#242).
    const labels = input.compartments.map((c) => {
      const sel = cellSelected(input!.selection, c.id);
      const { text, part: m, at } = sizeLabelAt(c, input!, k);
      const [dx, dy] = ex.offsetAt(at.x, at.y);
      const cx = X(at.x + dx);
      const cy = Y(at.y + dy);
      const fits = m.w * k > text.length * 6.6 + 8 && m.d * k > 18;
      return { c, sel, text, cx, cy, fits };
    });
    /** What a height tag keeps off, px (#242): the size labels shown (text and underline), the tile ids, and the tags placed before it. */
    const taken: Box[] = labels.filter((q) => q.fits || q.sel).map(({ text, cx, cy }) => ({ l: cx - (text.length * 6.6) / 2, r: cx + (text.length * 6.6) / 2, t: cy - 7, b: cy + 10 }));
    taken.push(...tileIdBoxes);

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
      // A press on a seam's line never drags (#214): it is taken, so it selects nothing under it either.
      // A tap there selects the seam where Join or Merge applies (#224).
      const taps = v.seam ? input!.seamTaps?.get(v.id) : undefined;
      const tapLabel = taps?.find((x) => !x.stretch)?.label;
      const stretchSpan = (keys: readonly string[]) => spanOf(v.id, keys);
      /** What a tap on the seam's line selects: all of it, or the stretch tapped (#259). */
      const seamSel = (stretch?: readonly string[]): Selection => ({ kind: "divider", id: v.id, ...(stretch ? { stretch } : {}) });
      const press = (e: PointerEvent, onSeam = false, tap?: Selection) => {
        if (e.button !== 0 || !editable()) return;
        e.stopPropagation();
        if (onSeam) {
          if (tap) seamPress = { x: e.clientX, y: e.clientY, sel: tap };
          return;
        }
        capture(svg, e.pointerId);
        events.select({ kind: "divider", id: v.id });
        const p = toMm(e);
        beginDrag(e, v.axis, c, snapLines(v.axis, c, (x) => x.dividerId === v.id));
        events.dragStart(v, p ? (vertical ? p.y : p.x) : NaN);
      };
      for (const { l } of offSeam) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
      // A seam along some parts of a wall cut at crossings (#188): the others are walls drawn like any other.
      if (v.seam && v.parts?.some((q) => !q.seam)) {
        const ps = v.parts;
        const unseamed = ps.flatMap((q, k): [number, number][] => (q.seam ? [] : [[k === 0 ? a : ps[k - 1].to, k === ps.length - 1 ? b : ps[k + 1].from]]));
        for (const { l } of unseamed.flatMap(([p, q]) => lineParts(vertical, c, p, q)).map(withLine)) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
      }
      /** A seam's hit line `l`: a tap selects `tap` where given (#224), else it does nothing (#214). */
      const seamHit = (l: { x1: number; y1: number; x2: number; y2: number }, tap?: SeamTapTarget) => {
        const kind = v.seamMode === "on" ? "on" : "auto";
        const sel = tap && seamSel(tap.stretch);
        const hit = s("line", {
          ...l,
          class: `dv-hit seam-hit${tap ? " tap" : ""}`,
          "data-div": v.id,
          "data-seam": kind,
          ...(tap ? { tabindex: "0", role: "button", "aria-label": tap.label } : {}),
          ...(tap?.stretch ? { "data-stretch": tap.stretch.join(" ") } : {}),
          style: `stroke-width:${tap ? seamHitPx() : hitPx()}px`,
        });
        hit.addEventListener("pointerdown", (e: PointerEvent) => press(e, true, sel));
        if (sel)
          hit.addEventListener("keydown", (e: KeyboardEvent) => {
            if ((e.key !== "Enter" && e.key !== " ") || !editable()) return;
            e.preventDefault();
            // The line goes with the redraw: the focus moves to the seam selected.
            focusSeam = v.id;
            events.select(sel);
            refocusSeam();
          });
        hits.push(hit);
      };
      for (const item of stepped ?? [...parts, ...offSeam]) {
        const { l } = item;
        if (!v.seam) out.push(s("line", { ...l, stroke: sel ? TEAL : INK, "stroke-width": DIV_PX }));
        // On the seam's line, it says which seam it is (#209): an auto seam looks like any other.
        const line = item as (typeof parts)[number];
        const onSeam = v.seam && !stepped && parts.includes(line);
        if (onSeam) {
          seamHit(l, tapLabel ? { label: tapLabel } : undefined);
          // Its stretches a tap selects (#259), over the line, each where it lies.
          for (const tap of taps?.filter((x) => x.stretch) ?? []) {
            const [p, q] = stretchSpan(tap.stretch!);
            const [from, to] = [Math.max(p, line.a), Math.min(q, line.b)];
            if (to > from) seamHit(lineAt(vertical, c, from, to, line.dx, line.dy), tap);
          }
          continue;
        }
        const hit = s("line", { ...l, class: `dv-hit ${v.axis}`, "data-div": v.id, style: `stroke-width:${hitPx()}px` });
        hit.addEventListener("pointerdown", (e: PointerEvent) => press(e));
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
        for (const { l } of ps) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit part sel-anchor" }));
        handles(ps);
      }
      // An auto seam on a divider (#202) lies between two compartments: drawn as the seam it is,
      // its two walls and the gap, never dashed (#209).
      if (sel) {
        // A divider: a thick teal line. A seam (#202): both its walls teal, one on each piece.
        // A stretch of a seam selected (#259): only its walls.
        const stretch = picked?.id === v.id && v.seam && picked.stretch ? stretchSpan(picked.stretch) : undefined;
        const lines = !v.seam ? [stepped ?? parts] : [wallParts(-1, stretch && [stretch]), wallParts(1, stretch && [stretch])];
        for (const ps of lines) {
          for (const { l } of ps) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": v.seam ? DIV_PX : DIV_PX + 2, class: v.seam ? "nohit" : "nohit sel-anchor" }));
        }
        // A seam's pill stands over its midpoint (#222), or its stretch's.
        if (v.seam) {
          const m = stretch ? (stretch[0] + stretch[1]) / 2 : (a + b) / 2;
          const [dx, dy] = ex.offsetAt(vertical ? c : m, vertical ? m : c);
          const x = vertical ? X(c + dx) : X(m + dx);
          const y = vertical ? Y(m + dy) : Y(c + dy);
          // Focusable, so a seam picked from the keyboard keeps the focus (#222).
          overlays.push(s("rect", { x, y, width: 0.01, height: 0.01, fill: "none", class: "nohit sel-anchor seam-anchor", tabindex: "-1", "data-seam": v.id }));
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
        ? v.parts.map((q) => ({ at: (q.from + q.to) / 2, from: q.from, to: q.to, notchAt: q.notchAt ?? (q.from + q.to) / 2, notch: q.effectiveNotch, seam: q.seam, height: q.height === undefined ? undefined : q.effectiveHeight }))
        : [{ at: mid, from: a, to: b, notchAt: mid, notch: v.effectiveNotch, seam: v.seam, height: v.height === undefined ? undefined : v.effectiveHeight }];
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
          // Bare "H40": above a left-to-right divider, right of a front-to-back one; clear of the line and the notch,
          // slid along the wall off size labels, tile ids and the tags already placed (#242).
          const m = at(mark.at);
          const tw = 7 + mm(mark.height).length * 6.8;
          const box: Box = vertical ? { l: m.x + DIV_PX / 2 + 4.5, r: m.x + DIV_PX / 2 + 4.5 + tw, t: m.y - 7, b: m.y + 7 } : { l: m.x - tw / 2, r: m.x + tw / 2, t: m.y - 18, b: m.y - 4 };
          const ends = [at(mark.from), at(mark.to)].map((p) => (vertical ? p.y : p.x));
          const slide = tagSlide(box, vertical ? "y" : "x", [ends[0], ends[1]], taken);
          taken.push(vertical ? { ...box, t: box.t + slide, b: box.b + slide } : { ...box, l: box.l + slide, r: box.r + slide });
          const pos = vertical ? { x: m.x + DIV_PX / 2 + 4.5, y: m.y + slide, "text-anchor": "start" } : { x: m.x + slide, y: m.y - 11, "text-anchor": "middle" };
          const tag = s("text", { ...pos, class: "hlbl" }, s("tspan", { class: "hlbl-h" }, "H"), s("tspan", { class: "hlbl-v" }, mm(mark.height)));
          heightTags.push(tag);
          hiMarks.height.push(tag.cloneNode(true) as SVGElement);
        }
      }
    }

    // The selected compartment's printed piece's walls (#214), each a grip; dragged, it pushes or pulls the pieces it touches.
    const pieceHits: SVGElement[] = [];
    (input.pieceWalls ?? []).forEach((pw, i) => {
      const vertical = pw.axis === "x";
      // Placed by the piece's own tile (`probe`, just inside it), never across a seam's gap.
      for (const q of lineParts(vertical, pw.probe, pw.a, pw.b)) {
        const l = lineAt(vertical, pw.line, q.a, q.b, q.dx, q.dy);
        const mx = (l.x1 + l.x2) / 2;
        const my = (l.y1 + l.y2) / 2;
        const [gw, gh] = vertical ? [8, 26] : [26, 8];
        // The wall the Size row moves: teal along it.
        if (pw.on) overlays.push(s("line", { ...l, stroke: TEAL, "stroke-width": DIV_PX, class: "nohit moving" }));
        pieceHits.push(s("rect", { x: mx - gw / 2, y: my - gh / 2, width: gw, height: gh, rx: 4, class: `handle piece-grip${pw.on ? " on" : ""}` }));
        const hit = s("line", { ...l, class: `dv-hit piece-hit ${pw.axis}`, "data-piece-wall": String(i), style: `stroke-width:${hitPx()}px` });
        hit.addEventListener("pointerdown", (e: PointerEvent) => {
          if (e.button !== 0 || !editable()) return;
          e.stopPropagation();
          capture(svg, e.pointerId);
          beginDrag(e, pw.axis, pw.line, snapLines(pw.axis, pw.line, () => false));
          // On a tappable seam (#224), a tap that doesn't move the wall selects the seam.
          const seam = seamAt(pw.axis, pw.line, e);
          if (seam && drag) drag.tap = () => events.select(seam);
          events.pieceWallStart(i);
        });
        pieceHits.push(hit);
      }
    });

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
    // Forced floor seams: open edges; assembled, a tick across the gap at each end. Inside one
    // compartment, so dashed along its line (the only dashed seam, #209); inert like any seam (#214).
    const forcedHits: SVGElement[] = [];
    input.forcedSeams.forEach((f, i) => {
      const vertical = f.axis === "x";
      const on = input!.selection?.kind === "forced" && input!.selection.id === String(i);
      for (const q of lineParts(vertical, f.position, ...f.span)) {
        const l = lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy);
        hiMarks.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": SEAM_GAP_PX }));
        overlays.push(s("line", { ...l, stroke: on ? TEAL : INK, "stroke-width": on ? DIV_PX : 1.6, "stroke-dasharray": "7 5", class: `nohit floor-seam${on ? " sel-anchor" : ""}` }));
        const hit = s("line", { ...l, class: "dv-hit seam-hit", "data-forced": String(i), style: `stroke-width:${hitPx()}px` });
        hit.addEventListener("pointerdown", (e: PointerEvent) => {
          if (e.button !== 0 || !editable()) return;
          e.stopPropagation();
        });
        forcedHits.push(hit);
      }
    });
    // A stepped seam where its wall moved off the line (#242): through that compartment's floor, dashed too.
    for (const f of input.floorSeams ?? []) {
      const vertical = f.axis === "x";
      for (const q of lineParts(vertical, f.position, ...f.span)) {
        const l = lineAt(vertical, f.position, q.a, q.b, q.dx, q.dy);
        hiMarks.forced.push(s("line", { ...l, stroke: TEAL, "stroke-width": SEAM_GAP_PX }));
        overlays.push(s("line", { ...l, stroke: INK, "stroke-width": 1.6, "stroke-dasharray": "7 5", class: "nohit floor-seam" }));
      }
    }
    for (const f of input.forcedSeams) {
      const vertical = f.axis === "x";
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
      if (shown.some((c) => outlinedByFloor(c, input!.segments))) {
        // The outline of its floor, the walls inside a piece filled, so only its outer walls show.
        const region = fillGaps(shown.flatMap((c) => floorRects(c)), pieceGap(input.wall, input.tileGap));
        out.push(...regionOutline(region, { class: "nohit sel-outline sel-anchor" }));
      } else if (cells.length) {
        const x0 = Math.min(...cells.map((c) => c.x));
        const y0 = Math.min(...cells.map((c) => c.y));
        const rect = { x: x0, y: y0, w: Math.max(...cells.map((c) => c.x + c.w)) - x0, d: Math.max(...cells.map((c) => c.y + c.d)) - y0 };
        for (const d of outlinesOf(rect)) out.push(s("path", { d, fill: "none", stroke: TEAL, "stroke-width": DIV_PX, class: "nohit sel-outline sel-anchor" }));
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
    out.push(...drawerHits, ...outlines, ...overlays, ...heightTags, ...forcedHits, ...hits, ...pieceHits, ...dragTag());

    // Compartment sizes
    labelEls.clear();
    for (const { c, sel, text, cx, cy, fits } of labels) {
      const raw = input.raw.get(c.id);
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

    // A gap selected (#202): a dashed teal outline just inside it.
    const gapSel = input.selection?.kind === "gap" ? input.gaps?.find((g) => g.id === input!.selection!.id) : undefined;
    if (gapSel) {
      const r = gapBox(gapSel, input.size, input.wall);
      const inset = 3;
      out.push(
        s("rect", {
          x: X(r.x) + inset,
          y: Y(r.y + r.d) + inset,
          width: Math.max(r.w * k - 2 * inset, 0),
          height: Math.max(r.d * k - 2 * inset, 0),
          rx: 4,
          fill: "rgba(11,122,112,.07)",
          stroke: TEAL,
          "stroke-width": 2.5,
          "stroke-dasharray": "6 4",
          class: "nohit sel-anchor",
        }),
      );
    }

    out.push(...strips(w, d));
    out.push(hiLayer);
    svg.replaceChildren(...out);
    paintHighlight();
    refocusSeam();
    afterDraw?.();
  }

  /** A wall's hit zone, px: about HIT_MM on the plan, never under HIT_PX. */
  function hitPx() {
    return Math.max(HIT_PX, HIT_MM * k);
  }

  /** A tappable seam's hit zone, px (#224): a wall's, and wide enough for a finger on a touch screen. */
  function seamHitPx() {
    return Math.max(hitPx(), matchMedia("(pointer: coarse)").matches ? SEAM_TOUCH_PX : 0);
  }

  /**
   * The tappable seam (#224) a piece's wall on `line` (mm) across `axis` stands on where `e` pressed it:
   * what a tap there selects (all of it, or its stretch, #259), or null. The piece's wall sits beside the seam's line, a wall and half the gap off it.
   */
  function seamAt(axis: Axis, line: number, e: PointerEvent): Selection {
    const taps = input?.seamTaps;
    const p = toMm(e);
    if (!taps?.size || !p || !input) return null;
    const vertical = axis === "x";
    const along = vertical ? p.y : p.x;
    for (const v of input.dividers) {
      if (!v.seam || v.axis !== axis) continue;
      const c = vertical ? v.x + v.w / 2 : v.y + v.d / 2;
      if (Math.abs(c - line) > input.wall + input.tileGap) continue;
      // All of it, or the stretch pressed (#259).
      const tap = taps.get(v.id)?.find((x) => {
        const [a, b] = x.stretch ? spanOf(v.id, x.stretch) : vertical ? [v.y, v.y + v.d] : [v.x, v.x + v.w];
        return along >= a && along <= b;
      });
      if (tap) return { kind: "divider", id: v.id, ...(tap.stretch ? { stretch: tap.stretch } : {}) };
    }
    return null;
  }

  /** Where a stretch of seam `id` lies along it (#259): from its first segment's start to its last's end, mm. */
  function spanOf(id: string, keys: readonly string[]): [number, number] {
    const xs = input!.segments.filter((x) => x.dividerId === id && keys.includes(segmentKey(x.cells)));
    return [Math.min(...xs.map((x) => x.from)), Math.max(...xs.map((x) => x.to))];
  }

  /** The dark tag with the dragged wall's line (#202), at the middle of the plan's side it moves along. */
  function dragTag(): SVGElement[] {
    if (!drag?.moved || dragAt === null || !input) return [];
    const vertical = drag.axis === "x";
    const text = mm(dragAt);
    const w = text.length * 7.5 + 16;
    const x = vertical ? X(dragAt) : X(input.size.w) + 6 - w - 6;
    const y = vertical ? Y(input.size.d) - TAG_H - 6 : Y(dragAt) - TAG_H / 2;
    const left = vertical ? x - w / 2 : x;
    return [
      s(
        "g",
        { class: "nohit drag-tag" },
        s("rect", { x: left, y, width: w, height: TAG_H, rx: 6, fill: "#15191E" }),
        s("text", { x: left + w / 2, y: y + TAG_H / 2 + 4, "text-anchor": "middle", fill: "#fff" }, text),
      ),
    ];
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

  // ---- interaction -------------------------------------------------------- //

  /**
   * mm moved since the drag started, and whether it lined up with another wall:
   * 0 until the press has travelled DRAG_MM (a click selects only).
   */
  const dragDelta = (e: PointerEvent) => {
    if (!drag) return { delta: 0, snapped: false };
    const px = (drag.axis === "x" ? 1 : -1) * ((drag.axis === "x" ? e.clientX : e.clientY) - drag.start);
    if (Math.abs(px) >= DRAG_MM * k && !drag.moved) drag.moved = true;
    if (!drag.moved) return { delta: 0, snapped: false };
    const out = inlineSnap(drag.line, px / k, drag.snaps);
    guide = out.snapped ? { axis: drag.axis, at: drag.line + out.delta } : null;
    dragAt = drag.line + out.delta;
    return out;
  };
  svg.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { delta, snapped } = dragDelta(e);
    events.drag(delta, false, snapped);
  });
  const end = (e: PointerEvent) => {
    // A press on a tappable seam's line (#224): released within a drag's start distance, it selects the seam.
    if (seamPress) {
      const { x, y, sel } = seamPress;
      seamPress = null;
      if (e.type === "pointerup" && Math.hypot(e.clientX - x, e.clientY - y) < DRAG_MM * k && editable()) events.select(sel);
    }
    if (!drag) return;
    const { delta, snapped } = dragDelta(e);
    const tap = drag.moved ? undefined : drag.tap;
    drag = null;
    const hadGuide = !!guide || dragAt !== null;
    guide = null;
    dragAt = null;
    const drawn = draws;
    events.drag(delta, true, snapped);
    // The guide and the tag go: the release's own render drew without them, else draw once here.
    if (hadGuide && draws === drawn) draw();
    if (tap && e.type === "pointerup") tap();
    // The press captured the pointer, so its click lands on the plan itself: never let it
    // clear the selection.
    justDragged = true;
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
    if (target.closest("[data-div], [data-forced], [data-piece-wall]")) return;
    if (target.closest("[data-drawer-wall]")) return events.outerWall();
    const gapId = target.closest("[data-gap]")?.getAttribute("data-gap");
    if (gapId) return events.select({ kind: "gap", id: gapId });
    const cellId = target.closest("[data-cell]")?.getAttribute("data-cell");
    if (!cellId) return events.select(null);
    events.select({ kind: "cell", id: cellId });
  });

  /** Where the selection is drawn on screen (#202): the action bar floats over it. Null when nothing is. */
  function selectionBox(): DOMRect | null {
    const els = [...svg.querySelectorAll(".sel-anchor")];
    if (!els.length) return null;
    const rs = els.map((el) => el.getBoundingClientRect());
    const l = Math.min(...rs.map((r) => r.left));
    const t = Math.min(...rs.map((r) => r.top));
    return new DOMRect(l, t, Math.max(...rs.map((r) => r.right)) - l, Math.max(...rs.map((r) => r.bottom)) - t);
  }

  return {
    /** Show nothing (a design with no layout to draw). */
    clear() {
      input = undefined;
      svg.replaceChildren();
      onMarks([]);
    },
    selectionBox,
    /** Run `fn` after every draw. */
    setAfterDraw(fn: (() => void) | null) {
      afterDraw = fn;
    },
    /** A wall is being dragged (the action bar hides). */
    dragging: () => !!drag?.moved,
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
    /**
     * Where the view puts the plan. Redraws only when its geometry or editability changes, and
     * `redraw` (false: a render follows at once, with the input the new frame is for).
     */
    setFrame(next: PlanFrame, redraw = true) {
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
        if (redraw) draw();
      } else if (was.labelOpacity !== next.labelOpacity) svg.style.setProperty("--lbl", String(next.labelOpacity));
    },
  };
}
