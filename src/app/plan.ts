import type { Axis, Compartment, GeneratedDivider, Rect, WallSegment } from "../core/index.js";
import type { CellColor } from "./cellcolors.js";
import type { Exploded } from "./pieces.js";
import type { ForcedSeam } from "./tileshape.js";

export { STRIP_GAP, STRIP_PX, TILE_ID_INSET, cellSelected, gapBox, selectedCells, sizeLabelAt } from "./planlayers.js";
export { hitAt, type Hit } from "./planhit.js";

export type Selection = { kind: "cell" | "divider" | "gap" | "forced"; id: string; piece?: readonly string[]; stretch?: readonly string[] } | null;

export interface PlanInput {
  size: { w: number; d: number };
  cornerRadius: number;
  wall: number;
  tileGap: number;
  compartments: Compartment[];
  raw: Map<string, Rect>;
  colors: Map<string, CellColor>;
  dividers: GeneratedDivider[];
  segments: WallSegment[];
  forcedSeams: ForcedSeam[];
  tiles: { id: string; x: number; y: number; w: number; d: number; fits: boolean }[];
  selection: Selection;
  preview: { cell: Rect; axis: Axis; centres: number[] } | null;
  resize?: { moving: { id: string; axis: Axis; side: 0 | 1 }[]; resized: string[] } | null;
  gaps?: readonly (Rect & { id: string })[];
  pieceWalls?: readonly { axis: Axis; line: number; probe: number; a: number; b: number; on?: boolean }[];
  seamTaps?: ReadonlyMap<string, readonly SeamTapTarget[]>;
}

export interface SeamTapTarget {
  label: string;
  stretch?: readonly string[];
}

export interface PlanFrame {
  width: number;
  height: number;
  k: number;
  ox: number;
  oy: number;
  exploded: Exploded;
  editable: boolean;
}

export interface PlanEvents {
  select(sel: Selection): void;
  dragStart(divider: GeneratedDivider): void;
  pieceWallStart(index: number): void;
  drag(deltaMm: number, done: boolean, snapped?: boolean): void;
  outerWall(): void;
}

export const DRAWER_SELECTOR = "[data-cell], [data-div], [data-drawer], [data-drawer-wall], [data-gap], [data-forced]";

/** What the Editor asks of the drawn plan: whether a wall is being dragged, and where the selection is on screen. */
export function planHandle() {
  let svg: SVGSVGElement | null = null;
  let moved = false;
  return {
    attach(el: SVGSVGElement | null) {
      svg = el;
    },
    setDragging(on: boolean) {
      moved = on;
    },
    dragging: () => moved,
    selectionBox(): DOMRect | null {
      const els = svg ? [...svg.querySelectorAll("[data-sel-anchor]")] : [];
      if (!els.length) return null;
      const rs = els.map((el) => el.getBoundingClientRect());
      const l = Math.min(...rs.map((r) => r.left));
      const t = Math.min(...rs.map((r) => r.top));
      return new DOMRect(l, t, Math.max(...rs.map((r) => r.right)) - l, Math.max(...rs.map((r) => r.bottom)) - t);
    },
  };
}

export type PlanHandle = ReturnType<typeof planHandle>;
