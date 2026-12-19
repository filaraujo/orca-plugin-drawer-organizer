import type { Preview } from "@storybook/react-vite";
// The app's tokens and shared rules first, as src/app/main.ts has them; components bring their own CSS (#424).
import "../src/app/tokens.css";
import "../src/app/global.css";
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
