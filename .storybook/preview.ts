// Every story draws plans with generate(), so manifold's WASM loads first.
import type { Preview } from "@storybook/html-vite";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { initGeometry } from "../src/core/index.js";

const preview: Preview = {
  parameters: { layout: "fullscreen" },
  loaders: [async () => initGeometry(new Uint8Array(await (await fetch(wasmUrl)).arrayBuffer()))],
};

export default preview;
