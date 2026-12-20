import type { Preview } from "@storybook/react-vite";
// The app's stylesheet first, as src/app/main.ts has it (ADR 0033).
import "../src/app/app.css";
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
