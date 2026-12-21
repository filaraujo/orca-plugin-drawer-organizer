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
import type { Action, BarAt } from "./actionbar.js";
import { pieceColoredCells, type CellColor, type ColoredCell } from "./cellcolors.js";
import { pieceWallLine, tileSeamIds } from "./dragstart.js";
import { planActions, type PlanAction } from "./planactions.js";
import type { SeamTapTarget, Selection } from "./plan.js";
import { planInput, type PlanExtras } from "./planinput.js";
import { seamTapTargets, tappableSeams } from "./seamjoin.js";
import { barItems, letterMap, pieceOf, printedPieces, sameLetters, withTileNames, type BarItem, type Piece } from "./tilebar.js";
import { draggedLayout, type WallDrag } from "./walldrag.js";

export interface Derived {
  readonly laid: ComputedLayout;
  readonly pieces: Piece[];
  readonly cells: ColoredCell[];
  readonly colors: Map<string, CellColor>;
  readonly planPieces: PlanPiece[];
  readonly taps: Map<string, SeamTapTarget[]>;
}

const layouts = new WeakMap<Design, ComputedLayout>();
export function laidOf(d: Design): ComputedLayout {
  let laid = layouts.get(d);
  if (!laid) layouts.set(d, (laid = layoutOf(d)));
  return laid;
}

const derivations = new WeakMap<GenerateResult, { design: Design; x: Derived }>();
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

export function named(d: Design, raw: GenerateResult): GenerateResult {
  const x = derived(d, raw);
  const r = withTileNames(d, raw, x.pieces);
  derivations.set(r, { design: d, x });
  return r;
}

/** Whether `r`'s tiles have their meshes: a plan (`planDesign`) has none. */
export const hasMeshes = (r: GenerateResult) => r.tiles.every((t) => t.stl.byteLength > 0);

/**
 * `r` with the meshes a build of its design made (#552), in its tiles' order. Keeps what's derived
 * from `r`, since none of that comes from the meshes.
 */
export function withMeshes(r: GenerateResult, stls: readonly Uint8Array[]): GenerateResult {
  if (stls.length !== r.tiles.length) throw new Error(`the 3D build made ${stls.length} tiles, the plan has ${r.tiles.length}`);
  const next = { ...r, tiles: r.tiles.map((t, i) => ({ ...t, stl: stls[i] })) };
  const known = derivations.get(r);
  if (known) derivations.set(next, known);
  return next;
}

export function lettered(d: Design, raw: GenerateResult): { design: Design; result: GenerateResult } {
  const x = derived(d, raw);
  const letters = letterMap(x.pieces);
  if (sameLetters(d.letters, letters)) return { design: d, result: named(d, raw) };
  const next = { ...d, letters };
  layouts.set(next, laidOf(d));
  derivations.set(raw, { design: next, x });
  return { design: next, result: named(next, raw) };
}

export function kept(selection: Selection, r: GenerateResult): Selection {
  const ids = new Set([...r.layout.compartments, ...r.layout.dividers, ...r.layout.gaps].map((x) => x.id));
  const forced = r.seams.filter((x) => x.kind === "forced").length;
  if (selection?.kind === "forced" ? Number(selection.id) >= forced : selection && !ids.has(selection.id)) return null;
  if (selection?.kind === "gap" && !r.layout.gaps.some((g) => g.id === selection.id)) return null;
  return selection;
}

export function withPiece(d: Design, r: GenerateResult, sel: Selection): Selection {
  if (sel?.kind !== "cell" || !sel.piece) return sel;
  return { ...sel, piece: pieceOf(derived(d, r).pieces, sel.id)?.ids ?? [sel.id] };
}

export function planInputOf(d: Design, r: GenerateResult, selection: Selection, extras: PlanExtras = {}) {
  const x = derived(d, r);
  return planInput(d, r, withPiece(d, r, selection), extras, x.laid, x.colors);
}

export function stripItems(d: Design, r: GenerateResult | undefined, problems: string[]): BarItem[] {
  return barItems(d, r, problems, r && derived(d, r));
}

export const planPieceOf = (d: Design, r: GenerateResult, id: string): PlanPiece | undefined => derived(d, r).planPieces.find((p) => p.ids.includes(id));

export interface PieceWall {
  ids: string[];
  side: PieceSide;
  mark: { axis: "x" | "y"; line: number; probe: number; a: number; b: number; on: boolean };
}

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

/** Where the action bar goes after the plan draws: over the selection, unless `hidden`, mid-drag, or there's nothing to do. */
export function barAt(plan: { dragging(): boolean; selectionBox(): DOMRect | null }, container: HTMLElement, acts: () => Action[], hidden = false): BarAt | null {
  if (hidden || plan.dragging()) return null;
  const all = acts();
  const box = all.length ? plan.selectionBox() : null;
  if (!box) return null;
  const a = container.getBoundingClientRect();
  return { acts: all, sel: { left: box.left - a.left, right: box.right - a.left, top: box.top - a.top, bottom: box.bottom - a.top }, area: { w: a.width, h: a.height } };
}

export interface DragHooks {
  design(): Design | undefined;
  frame(next: Design): boolean;
  release(base: Design, next: LayoutNode, drag: WallDrag, deltaMm: number): void;
}

export interface PlanSession {
  readonly drag: WallDrag | null;
  start(drag: WallDrag | null): void;
  cancel(): void;
  stop(): void;
  to(deltaMm: number, done: boolean, snapped: boolean): void;
  /** The seams' tap targets; while `held` (a drag is running, by default), the ones from before it. */
  seamTaps(d: Design, r: GenerateResult, held?: boolean): Map<string, SeamTapTarget[]>;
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
      if (!moved) {
        // Released where it can't go: the drag still ends.
        if (done) drag = null;
        return;
      }
      const next = moved.layout;
      cancelAnimationFrame(frameId);
      if (done) {
        drag = null;
        hooks.release(base, next, d, deltaMm);
      } else if (base.layout !== next) {
        frameId = requestAnimationFrame(() => {
          const ok = hooks.frame({ ...base, layout: next });
          if (!d.piece) d.limit = !ok;
        });
      } else d.limit = false;
    },
    seamTaps(d, r, held = !!drag) {
      if (tapMemo?.design === d) return tapMemo.taps;
      if (held && tapMemo) return tapMemo.taps;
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
