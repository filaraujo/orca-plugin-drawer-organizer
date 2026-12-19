import { Canvas, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import type { OrthographicCamera } from "three";
import type { Camera } from "../../camera.js";
import type { ColoredCell } from "../../cellcolors.js";
import { INK } from "../../modelface.js";
import { TILE_ID_INSET } from "../../plan.js";
import {
  FAR,
  NO_SHAPE,
  cellMarks,
  colourTiles,
  disposeTiles,
  placeCamera,
  tileMeshes,
  type PreviewSelection,
  type PreviewShape,
  type PreviewTile,
  type TileMesh,
} from "../../preview.js";
import { createStore, useStore, type Store } from "../../store.js";

const LINE_ALPHA = 0.8;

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

/**
 * The 3D preview: the tiles' meshes, coloured by face and selection, seen from the view's camera.
 * It draws only when the view gives it a frame (`frameloop="never"`), so the 3D moves with the plan and marks drawn over it.
 */
export function Preview3D({ store }: { store: PreviewStore }) {
  return (
    <Canvas
      flat
      orthographic
      frameloop="never"
      dpr={window.devicePixelRatio}
      gl={{ antialias: true, alpha: true }}
      camera={{ manual: true, near: 1, far: 2 * FAR, left: -1, right: 1, top: 1, bottom: -1 }}
      style={{ pointerEvents: "none" }}
    >
      <Scene store={store} />
    </Canvas>
  );
}

function Scene({ store }: { store: PreviewStore }) {
  const model = useStore(store, (s) => s.model);
  const selection = useStore(store, (s) => s.selection);
  const frame = useStore(store, (s) => s.frame);
  const gl = useThree((s) => s.gl);
  const meshes = useMemo(
    () => tileMeshes(model.tiles, model.shape, model.cells, getComputedStyle(gl.domElement).fontFamily, gl.capabilities.getMaxAnisotropy()),
    [model, gl],
  );
  useEffect(() => () => disposeTiles(meshes), [meshes]);
  const marks = useMemo(() => cellMarks(meshes, model.shape, model.cells, selection), [meshes, model, selection]);
  const k = frame?.cam.k ?? 1;
  const offset = (id: string) => frame?.offsets.get(id) ?? [0, 0];

  return (
    <>
      <group>
        {meshes.map((m) => (
          <Tile key={m.tile.id} mesh={m} offset={offset(m.tile.id)} k={k} />
        ))}
      </group>
      <group>
        {marks.map((p) => {
          const [dx, dy] = offset(p.id);
          return (
            <mesh key={p.id} renderOrder={1} position={[p.at[0] + dx, p.at[1] + dy, p.at[2]]}>
              <planeGeometry args={[p.w, p.d]} />
              <meshBasicMaterial color={p.color} />
            </mesh>
          );
        })}
      </group>
      <Colours meshes={meshes} model={model} selection={selection} />
      <Draw frame={frame} empty={!model.tiles.length} meshes={meshes} selection={selection} />
    </>
  );
}

function Tile({ mesh: m, offset: [dx, dy], k }: { mesh: TileMesh; offset: readonly [number, number]; k: number }) {
  return (
    <>
      <mesh geometry={m.geometry} position={[m.at[0] + dx, m.at[1] + dy, m.at[2]]} rotation-z={m.tile.rotated ? -Math.PI / 2 : 0}>
        <meshBasicMaterial vertexColors polygonOffset polygonOffsetFactor={1} polygonOffsetUnits={1} />
        {m.lines && (
          <lineSegments geometry={m.lines}>
            <lineBasicMaterial color={INK} transparent opacity={LINE_ALPHA} />
          </lineSegments>
        )}
      </mesh>
      {m.id && (
        <mesh geometry={m.id.geometry} renderOrder={2} position={[m.id.at[0] + dx - TILE_ID_INSET / k, m.id.at[1] + dy + TILE_ID_INSET / k, m.id.at[2]]} scale={1 / k}>
          <meshBasicMaterial map={m.id.texture} transparent depthWrite={false} />
        </mesh>
      )}
    </>
  );
}

/** Sets the meshes' vertex colours; a sibling before `Draw`, so its layout effect runs first. */
function Colours({ meshes, model, selection }: { meshes: TileMesh[]; model: PreviewModel; selection: PreviewSelection }) {
  useLayoutEffect(() => colourTiles(meshes, model.shape, model.cells, selection), [meshes, model, selection]);
  return null;
}

/** Draws once everything above is in place: on each frame, and to clear the canvas when the model is. */
function Draw({ frame, empty, meshes, selection }: { frame: PreviewFrame | null; empty: boolean; meshes: TileMesh[]; selection: PreviewSelection }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera) as OrthographicCamera;
  const size = useThree((s) => s.size);
  useLayoutEffect(() => {
    if (frame) placeCamera(camera, frame.cam, frame.width, frame.height);
    if ((frame && frame.opacity > 0) || empty) gl.render(scene, camera);
  }, [frame, empty, meshes, selection, size, gl, scene, camera]);
  return null;
}
