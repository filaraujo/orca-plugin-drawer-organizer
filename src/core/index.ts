// Core: pure, deterministic design -> tiles generator. No DOM, no host.
import Module from "manifold-3d/manifold.js";
import type { Manifold } from "manifold-3d/manifold.js";
import { encodeStl } from "./stl.js";

export interface Design {
  schemaVersion: 1;
  name: string;
  drawer: { w: number; d: number; h: number };
}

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
}

type Wasm = Awaited<ReturnType<typeof Module>>;
let wasm: Wasm | undefined;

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

export function generate(design: Design): GenerateResult {
  if (!wasm) throw new Error("initGeometry() must be awaited before generate()");
  const { w, d, h } = design.drawer;
  const solid: Manifold = wasm.Manifold.cube([w, d, h]);
  const tile: Tile = {
    id: "r1c1",
    row: 1,
    col: 1,
    rotated: false,
    footprint: { x: 0, y: 0, w, d },
    stl: encodeStl(solid.getMesh()),
  };
  solid.delete();
  return { tiles: [tile], seams: [], warnings: [] };
}
