// The plan session (#273): what the editor and the plan stories' live plan (src/scenarios/live.ts)
// work out for the design on the plan, written once, so the stories' play tests run the editor's code.
// What a design derives (its layout, printed pieces, colours, planner pieces, seam taps) is worked out
// once per design and result, however many times a render asks; the session's own state is the seam
// taps and actions last worked out, and the wall drag under way.
import {
  innerRegion,
  layoutOf,
  planPieces,
  type ComputedLayout,
  type Design,
  type GenerateResult,
  type LayoutNode,
  type PieceSide,
  type PlanPiece,
} from "../core/index.js";
import { showPill, type Action } from "./actionbar.js";
import { pieceColoredCells, type CellColor, type ColoredCell } from "./cellcolors.js";
import { pieceWallLine, tileSeamIds } from "./dragstart.js";
import { planActions, type PlanAction } from "./planactions.js";
import type { SeamTapTarget, Selection } from "./plan.js";
import { planInput, type PlanExtras } from "./planinput.js";
import { seamTapTargets, tappableSeams } from "./seamjoin.js";
import { barItems, letterMap, pieceOf, printedPieces, sameLetters, withTileNames, type BarItem, type Piece } from "./tilebar.js";
import { draggedLayout, type WallDrag } from "./walldrag.js";

/** What a design shown on the plan derives, each worked out on its first ask. */
export interface Derived {
  /** The design's layout (`layoutOf`). */
  readonly laid: ComputedLayout;
  /** Its printed pieces (`printedPieces`). */
  readonly pieces: Piece[];
  /** Its compartments in their pieces' colours (`pieceColoredCells`), and those colours by id. */
  readonly cells: ColoredCell[];
  readonly colors: Map<string, CellColor>;
  /** The planner's pieces, parted by seams and the tile plan's cuts (#214). */
  readonly planPieces: PlanPiece[];
  /** The seams a tap on their line selects (#224), named by their pieces. */
  readonly taps: Map<string, SeamTapTarget[]>;
}

const layouts = new WeakMap<Design, ComputedLayout>();
/** `d`'s layout, worked out once per design: a design is never changed once shown. */
export function laidOf(d: Design): ComputedLayout {
  let laid = layouts.get(d);
  if (!laid) layouts.set(d, (laid = layoutOf(d)));
  return laid;
}

const derivations = new WeakMap<GenerateResult, { design: Design; x: Derived }>();
/** What design `d`, generated as `r`, derives: remembered per result. */
export function derived(d: Design, r: GenerateResult): Derived {
  const known = derivations.get(r);
  if (known?.design === d) return known.x;
  const x = derive(d, r);
  derivations.set(r, { design: d, x });
  return x;
}

function derive(d: Design, r: GenerateResult): Derived {
  let pieces: Piece[] | undefined;
  let cells: ColoredCell[] | undefined;
  let colors: Map<string, CellColor> | undefined;
  let planned: PlanPiece[] | undefined;
  let taps: Map<string, SeamTapTarget[]> | undefined;
  return {
    get laid() {
      return laidOf(d);
    },
    get pieces() {
      return (pieces ??= printedPieces(d, r, laidOf(d)));
    },
    get cells() {
      return (cells ??= pieceColoredCells(d, r, laidOf(d)));
    },
    get colors() {
      return (colors ??= new Map(this.cells.map((c) => [c.id, c.color])));
    },
    get planPieces() {
      return (planned ??= planPieces(laidOf(d), new Set(tileSeamIds(r.layout.dividers))));
    },
    get taps() {
      const all = this.pieces;
      return (taps ??= seamTapTargets(tappableSeams(d, r, laidOf(d), all.map((p) => p.ids)), (id) => pieceOf(all, id)?.name ?? ""));
    },
  };
}

/**
 * `raw`, as `d` generated, with its tiles named by their pieces (`withTileNames`). The named result derives
 * what `raw` does (the same footprints, compartments and dividers), so the pieces are worked out once.
 */
export function named(d: Design, raw: GenerateResult): GenerateResult {
  const x = derived(d, raw);
  const r = withTileNames(d, raw, x.pieces);
  derivations.set(r, { design: d, x });
  return r;
}

/**
 * `d` with its compartments' piece letters as its printed pieces have them now (`Design.letters`, #230),
 * and `raw` named for it (`named`). The editor letters every design it shows, so the next edit, made from
 * it, keeps them: a piece keeps its letter, a new one takes the first free letter.
 */
export function lettered(d: Design, raw: GenerateResult): { design: Design; result: GenerateResult } {
  const x = derived(d, raw);
  const letters = letterMap(x.pieces);
  if (sameLetters(d.letters, letters)) return { design: d, result: named(d, raw) };
  const next = { ...d, letters };
  // Lettered as `d` resolves them: the same pieces, layout and colours.
  layouts.set(next, laidOf(d));
  derivations.set(raw, { design: next, x });
  return { design: next, result: named(next, raw) };
}

/** The selection after an edit that generated `r`: kept while what it picks is still there, else none. */
export function kept(selection: Selection, r: GenerateResult): Selection {
  const ids = new Set([...r.layout.compartments, ...r.layout.dividers, ...r.layout.gaps].map((x) => x.id));
  // A forced seam by its place among them; it goes when there's no seam there any more.
  const forced = r.seams.filter((x) => x.kind === "forced").length;
  if (selection?.kind === "forced" ? Number(selection.id) >= forced : selection && !ids.has(selection.id)) return null;
  if (selection?.kind === "gap" && !r.layout.gaps.some((g) => g.id === selection.id)) return null;
  return selection;
}

/** A piece selection with its compartments as they are now (an edit may have joined or parted some). */
export function withPiece(d: Design, r: GenerateResult, sel: Selection): Selection {
  if (sel?.kind !== "cell" || !sel.piece) return sel;
  return { ...sel, piece: pieceOf(derived(d, r).pieces, sel.id)?.ids ?? [sel.id] };
}

/** The plan's input (`planInput`) for `d` as `r`, with `selection`'s piece as it is now, from what the design derives. */
export function planInputOf(d: Design, r: GenerateResult, selection: Selection, extras: PlanExtras = {}) {
  const x = derived(d, r);
  return planInput(d, r, withPiece(d, r, selection), extras, x.laid, x.colors);
}

/** The strip's items (`barItems`), from what the design derives. */
export function stripItems(d: Design, r: GenerateResult | undefined, problems: string[]): BarItem[] {
  return barItems(d, r, problems, r && derived(d, r));
}

/** The printed piece (the planner's) holding a compartment (#214). */
export const planPieceOf = (d: Design, r: GenerateResult, id: string): PlanPiece | undefined => derived(d, r).planPieces.find((p) => p.ids.includes(id));

/** A printed piece's wall grip (#214): the piece's compartments, the side, and its mark on the plan. */
export interface PieceWall {
  ids: string[];
  side: PieceSide;
  mark: { axis: "x" | "y"; line: number; probe: number; a: number; b: number; on: boolean };
}

/**
 * The four walls of the printed piece holding the selected compartment (#214), each a grip: left, right,
 * front, back. `on`: the wall a Size row moves (the editor's). Dividers inside the piece get none.
 */
export function pieceWalls(d: Design, r: GenerateResult, selection: Selection, on: (side: PieceSide) => boolean = () => false): PieceWall[] {
  if (selection?.kind !== "cell") return [];
  const piece = planPieceOf(d, r, selection.id);
  if (!piece) return [];
  const region = innerRegion(d);
  const t = d.wall;
  const p = piece.rect;
  return (["x", "y"] as const).flatMap((axis) => {
    const [lo, hi] = axis === "x" ? [p.x, p.x + p.w] : [p.y, p.y + p.d];
    const [a, b] = axis === "x" ? [p.y, p.y + p.d] : [p.x, p.x + p.w];
    return [false, true].map((high) => {
      const side = { axis, high };
      return { ids: piece.ids, side, mark: { axis, line: pieceWallLine(p, region, t, side), probe: high ? hi - t / 2 : lo + t / 2, a, b, on: on(side) } };
    });
  });
}

/** Place the action bar `pill` over the plan's selection in `container`, or hide it: `hidden`, mid-drag, or nothing to do. */
export function placeBar(pill: HTMLElement, plan: { dragging(): boolean; selectionBox(): DOMRect | null }, container: HTMLElement, acts: () => Action[], hidden = false) {
  // Checked first: mid-drag every frame is a new design, so its actions would be worked out (a tile plan) and never shown.
  if (hidden || plan.dragging()) {
    pill.hidden = true;
    return;
  }
  const all = acts();
  const box = all.length ? plan.selectionBox() : null;
  if (!box) {
    pill.hidden = true;
    return;
  }
  showPill(pill, all, box, container);
}

/** How a session shows a wall drag: its frames, and its release. */
export interface DragHooks {
  /** The design the drag moves, as shown now. */
  design(): Design | undefined;
  /** A frame mid-drag, on the next animation frame: show `next`; false when it doesn't build (the drag holds at the last that did). */
  frame(next: Design): boolean;
  /** The release: `base` the design shown, `next` the layout let go at (`base.layout` when it didn't move), `drag` the drag that ended. */
  release(base: Design, next: LayoutNode, drag: WallDrag, deltaMm: number): void;
}

/** A plan session: the seam taps and actions last worked out, and the wall drag under way. */
export interface PlanSession {
  /** The wall drag under way, if any. */
  readonly drag: WallDrag | null;
  /** Start a drag (null: none), a pending frame dropped. */
  start(drag: WallDrag | null): void;
  /** Drop the pending frame, the drag kept. */
  cancel(): void;
  /** End the drag where it is, its pending frame dropped. */
  stop(): void;
  /** The pointer moved the drag `deltaMm` (`done`: let go), snapped or not; see walldrag.ts. */
  to(deltaMm: number, done: boolean, snapped: boolean): void;
  /** The seam taps of `d` as `r` (#224): worked out once per design; a drag frame taps none, so mid-drag the last stand. */
  seamTaps(d: Design, r: GenerateResult): Map<string, SeamTapTarget[]>;
  /** What `selection` can do (`planActions`), wired by `wire`: worked out once per design and selection, as every draw places the bar. */
  actions(d: Design, r: GenerateResult, selection: Selection, wire: (a: PlanAction) => Action): Action[];
}

export function createPlanSession(hooks: DragHooks): PlanSession {
  let drag: WallDrag | null = null;
  let frameId = 0;
  let tapMemo: { design: Design; taps: Map<string, SeamTapTarget[]> } | null = null;
  let actMemo: { design: Design; key: string; acts: Action[] } | null = null;
  return {
    get drag() {
      return drag;
    },
    start(next) {
      cancelAnimationFrame(frameId);
      drag = next;
    },
    cancel() {
      cancelAnimationFrame(frameId);
    },
    stop() {
      cancelAnimationFrame(frameId);
      drag = null;
    },
    to(deltaMm, done, snapped) {
      const base = hooks.design();
      if (!drag || !base) return;
      const d = drag;
      const moved = draggedLayout(base, d, deltaMm, snapped);
      if (!moved) return;
      const next = moved.layout;
      cancelAnimationFrame(frameId);
      if (done) {
        drag = null;
        hooks.release(base, next, d, deltaMm);
      } else if (base.layout !== next) {
        frameId = requestAnimationFrame(() => {
          const ok = hooks.frame({ ...base, layout: next });
          // Refused: the drag stays at the last frame that built, the limit (#180).
          if (!d.piece) d.limit = !ok;
        });
      } else d.limit = false;
    },
    seamTaps(d, r) {
      if (tapMemo?.design === d) return tapMemo.taps;
      // A live drag builds a new design every frame and taps none: the last seams stand until it ends.
      if (drag && tapMemo) return tapMemo.taps;
      tapMemo = { design: d, taps: derived(d, r).taps };
      return tapMemo.taps;
    },
    actions(d, r, selection, wire) {
      if (!selection) return [];
      const key = JSON.stringify(selection);
      if (actMemo?.design !== d || actMemo.key !== key) actMemo = { design: d, key, acts: planActions(d, r, selection).map(wire) };
      return actMemo.acts;
    },
  };
}
