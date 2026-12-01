// Bundles the TypeScript profiler (scripts/profile/main.ts) for Node and runs it.
import { build } from "esbuild";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outFile = join(root, "dist", "profile.mjs");

await build({
  entryPoints: [join(root, "scripts/profile/main.ts")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node22",
  // manifold-3d finds its wasm beside itself in node_modules.
  packages: "external",
  outfile: outFile,
  logLevel: "warning",
});
await import(pathToFileURL(outFile).href);
