// Every story draws plans with generate(), so manifold's WASM loads first: once,
// however many stories render.
import type { Preview } from "@storybook/html-vite";
import wasmUrl from "manifold-3d/manifold.wasm?url";
import { initGeometry } from "../src/core/index.js";

const geometry = fetch(wasmUrl)
  .then((res) => res.arrayBuffer())
  .then((buf) => initGeometry(new Uint8Array(buf)));

const preview: Preview = {
  parameters: { layout: "fullscreen" },
  loaders: [() => geometry],
};

export default preview;
