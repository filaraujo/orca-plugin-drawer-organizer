import { useSyncExternalStore } from "react";
import type { Axis, Design, GenerateResult } from "../core/index.js";
import type { SectionKey } from "./designsections.js";
import type { Selection } from "./plan.js";
import type { WallSide } from "./resize.js";
import type { SplitSpec } from "./split.js";

/**
 * State with `subscribe`, the bridge between React and the code that edits it outside React
 * (docs/adr/0031). A change makes a new state object, never edits the old one; listeners
 * hear `(next, prev)` once per change, or once per `batch`, and compare fields to see what
 * changed. A `set` from inside a listener is heard after the current round, with the state
 * that round saw as `prev`.
 */
export interface Store<T> {
  get(): T;
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  /** Runs `fn` with listeners held until it returns, then tells them once. */
  batch<R>(fn: () => R): R;
  subscribe(listener: (next: T, prev: T) => void): () => void;
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial;
  let heard = initial;
  let held = 0;
  let telling = false;
  const listeners = new Set<(next: T, prev: T) => void>();

  function tell() {
    if (held || telling) return;
    telling = true;
    let failed: { error: unknown } | null = null;
    while (heard !== state) {
      const prev = heard;
      const next = (heard = state);
      for (const l of [...listeners]) {
        try {
          l(next, prev);
        } catch (error) {
          failed ??= { error };
        }
      }
    }
    telling = false;
    // One listener failing doesn't keep the change from the others.
    if (failed) throw failed.error;
  }

  return {
    get: () => state,
    set(patch) {
      const p = typeof patch === "function" ? patch(state) : patch;
      if (!(Object.keys(p) as (keyof T)[]).some((k) => !Object.is(p[k], state[k]))) return;
      state = { ...state, ...p };
      tell();
    },
    batch(fn) {
      held++;
      try {
        return fn();
      } finally {
        held--;
        tell();
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

/**
 * One field (or value made from the state) of `store`, read in a component. `pick` returns something
 * already in the state, so it stays the same object between changes. A page built ahead of the app
 * (`pages/prerender.tsx`) reads the state as it is.
 */
export function useStore<T extends object, V>(store: Store<T>, pick: (s: T) => V): V {
  const get = () => pick(store.get());
  return useSyncExternalStore(store.subscribe, get, get);
}

export type SplitUi = { axis: Axis; mode: SplitSpec["mode"]; n: string; mm: string; fromEnd: boolean; ratio: string };
export type SaveState = "saved" | "saving" | "failed" | "off";
export interface ExportUi {
  open: boolean;
  /** The tiles to export, `null` for all. */
  picked: Set<string> | null;
  /** Opened from a tile, so the map is off unless asked for. */
  fromTile: boolean;
  map: boolean;
  /** The map toggle as last set from the Export button, kept between openings. */
  mapPref: boolean;
  json: boolean;
}

/** What the Editor shows: the design open in it, what is selected, and its panels. */
export interface EditorState {
  design: Design | undefined;
  /** `design` generated, unless it can't be built. */
  result: GenerateResult | undefined;
  /** The last design that built and its result: the plan keeps showing it while `design` has problems. */
  good: { design: Design; result: GenerateResult } | undefined;
  problems: string[];
  /** The open design's saved id, `null` until its first save. */
  currentId: string | null;
  save: SaveState;
  canUndo: boolean;
  canRedo: boolean;
  renaming: boolean;

  selection: Selection;
  tab: "sel" | "design";
  /** Bumped to draw the Design tab's form again from the design, not keep the one being typed in. */
  formKey: number;
  /** The design with the Design tab's edits not yet applied: typed in the last moment, or picked and waiting a frame. */
  draft: Design | undefined;
  /** The Design tab's open section. */
  openSec: SectionKey | null;
  /** The tiles bar item whose popover is open. */
  picked: string | null;
  /** The piece under the pointer in the tiles bar. */
  hoverPiece: string | null;
  /** Tiles bar items just made by a fix, marked new the next time the bar draws. */
  fresh: ReadonlySet<string>;
  /** A wall or piece is being dragged on the plan: the inspector holds its divider actions and doesn't try piece walls. */
  dragging: boolean;
  /** The pointer or focus is in the inspector: the plan previews the split. */
  inspecting: boolean;
  split: SplitUi;
  /** The split axis under the pointer, previewed in place of `split.axis`. */
  hoverAxis: Axis | null;
  /** A typed position or size the design refused, kept to show again with its reason. */
  posError: { id: string; raw: string; text: string } | null;
  sizeError: { id: string; axis: Axis; raw: string; text: string } | null;
  /** Which wall of a compartment its size row moves, by `${cell}:${axis}`. */
  wallPick: Readonly<Record<string, WallSide>>;
  /** The size a piece's row shows, its outer or its inner. Kept from design to design. */
  pieceSize: "outer" | "inner";
  exp: ExportUi;
}

export const editorState = (): EditorState => ({
  design: undefined,
  result: undefined,
  good: undefined,
  problems: [],
  currentId: null,
  save: "saved",
  canUndo: false,
  canRedo: false,
  renaming: false,
  selection: null,
  tab: "sel",
  formKey: 0,
  draft: undefined,
  openSec: null,
  picked: null,
  hoverPiece: null,
  fresh: new Set(),
  dragging: false,
  inspecting: false,
  split: { axis: "x", mode: "equal", n: "2", mm: "50", fromEnd: false, ratio: "1:1" },
  hoverAxis: null,
  posError: null,
  sizeError: null,
  wallPick: {},
  pieceSize: "outer",
  exp: { open: false, picked: null, fromTile: false, map: true, mapPref: true, json: false },
});

export type EditorStore = Store<EditorState>;
export const createEditorStore = () => createStore(editorState());
