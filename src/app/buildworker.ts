// The Web Worker that builds the tiles' meshes off the main thread (#552); `meshbuild.ts` talks to it.
// It loads the WASM from the bytes the page fetched, so it needs no URL of its own.
import { generate, initGeometry, type Design } from "../core/index.js";
import type { BuildReply, BuildRequest } from "./meshbuild.js";

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<BuildRequest>) => void) | null;
  postMessage(message: BuildReply, transfer: Transferable[]): void;
};

let ready: Promise<void> = Promise.reject(new Error("the 3D builder has no WASM"));
ready.catch(() => {});

function build(design: Design) {
  const stls = generate(design).tiles.map((t) => t.stl);
  const buffers = [...new Set(stls.map((s) => s.buffer as ArrayBuffer))];
  scope.postMessage({ stls }, buffers);
}

scope.onmessage = async ({ data }) => {
  if ("wasm" in data) {
    ready = initGeometry(data.wasm);
    ready.catch(() => {});
    return;
  }
  try {
    await ready;
    build(data.design);
  } catch (e) {
    scope.postMessage({ error: e instanceof Error ? e.message : String(e) }, []);
  }
};
