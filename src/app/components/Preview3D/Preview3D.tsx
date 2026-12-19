import { useLayoutEffect, useRef } from "react";
import type { Camera } from "../../camera.js";
import type { ColoredCell } from "../../cellcolors.js";
import { NO_SHAPE, createPreview, type PreviewSelection, type PreviewShape, type PreviewTile } from "../../preview.js";
import { createStore, useStore, type Store } from "../../store.js";

export interface PreviewModel {
  tiles: PreviewTile[];
  shape: PreviewShape;
  cells: ColoredCell[];
}

/** Where the view's camera is this frame, the canvas size, each tile's exploded offset, and how much the 3D shows (0 in the plan). */
export interface PreviewFrame {
  cam: Camera;
  width: number;
  height: number;
  offsets: ReadonlyMap<string, [number, number]>;
  opacity: number;
}

/** What the 3D preview draws. The view sets it: `frame` changes every animation frame, so it isn't in the Editor store. */
export interface PreviewState {
  /** The tiles' meshes; a new model rebuilds them. */
  model: PreviewModel;
  selection: PreviewSelection;
  /** `null` until the view has a size and a design. */
  frame: PreviewFrame | null;
}

export type PreviewStore = Store<PreviewState>;

export const EMPTY_MODEL: PreviewModel = { tiles: [], shape: NO_SHAPE, cells: [] };

export const createPreviewStore = () => createStore<PreviewState>({ model: EMPTY_MODEL, selection: { cell: null, divider: null }, frame: null });

/** The 3D preview: the tiles' meshes on a WebGL canvas, coloured by face and selection, seen from the view's camera. */
export function Preview3D({ store }: { store: PreviewStore }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createPreview>>(null);
  const model = useStore(store, (s) => s.model);
  const selection = useStore(store, (s) => s.selection);
  const frame = useStore(store, (s) => s.frame);

  useLayoutEffect(() => {
    const made = createPreview(canvas.current!);
    scene.current = made;
    return () => {
      scene.current = null;
      made.dispose();
    };
  }, []);

  useLayoutEffect(() => {
    scene.current!.update(model.tiles, model.shape, model.cells);
  }, [model]);

  useLayoutEffect(() => {
    scene.current!.setSelection(selection);
  }, [selection]);

  // After the meshes and colours above: a frame draws, and so does clearing the model (an empty canvas).
  useLayoutEffect(() => {
    const p = scene.current!;
    if (frame) {
      p.setOffsets(frame.offsets);
      p.setCamera(frame.cam, frame.width, frame.height);
    }
    if ((frame && frame.opacity > 0) || !model.tiles.length) p.render();
  }, [model, selection, frame]);

  return <canvas ref={canvas} />;
}
