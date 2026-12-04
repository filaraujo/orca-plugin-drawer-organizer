// The app: hosted on Cloudflare Workers (deploy.yml), run locally (`npm run
// serve`), and loaded by the plugin's Python shim as its OrcaSlicer tab.
// src/app/index.html with the app bundle, manifold WASM and the user guide inline, started from
// src/web/main.ts, which picks browser or plugin storage.
// Writes dist/web/index.html: one file, so it works under any base path and
// fetches nothing.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { guidePages } from "./guide-pages.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "web");
const guide = guidePages(join(root, "docs", "guide"));

const bundle = await build({
  entryPoints: [join(root, "src/web/main.ts")],
  bundle: true,
  write: false,
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  loader: { ".wasm": "binary" },
  external: ["node:module"],
  // manifold.js builds a URL from import.meta.url (empty in an IIFE). Any valid
  // base works: the wasm bytes are passed in, so nothing is fetched from it.
  define: { "import.meta.url": JSON.stringify("file:///drawer-insert/"), __APP_VERSION__: JSON.stringify(version), __GUIDE__: JSON.stringify(guide) },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text.replaceAll("</script", "<\\/script");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
const page = html.replace("/*BUNDLE*/", () => js);
if (page === html) throw new Error("index.html is missing the /*BUNDLE*/ marker");

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), page);
console.log(`built ${join(outDir, "index.html")} v${version} (${(page.length / 1024).toFixed(0)} KiB)`);
