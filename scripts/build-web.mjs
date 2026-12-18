import { build } from "esbuild";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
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
  define: { __APP_VERSION__: JSON.stringify(version), __GUIDE__: JSON.stringify(guide) },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text.replaceAll("</script", "<\\/script");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
const page = html.replace("/*BUNDLE*/", () => js);
if (page === html) throw new Error("index.html is missing the /*BUNDLE*/ marker");

const worker = await build({
  entryPoints: [join(root, "src/worker/index.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2022",
  conditions: ["worker", "browser"],
  logLevel: "warning",
});
const workerDir = join(root, "dist", "worker");
mkdirSync(workerDir, { recursive: true });
writeFileSync(join(workerDir, "index.js"), worker.outputFiles[0].text);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), page);
// The site's icons (npm run icons draws them), linked from every page's <head>.
copyFileSync(join(root, "assets/favicon.svg"), join(outDir, "favicon.svg"));
copyFileSync(join(root, "assets/icon-512.png"), join(outDir, "apple-touch-icon.png"));
// The plugin hub listing's pictures (npm run hub-images draws them), linked from
// assets/hub/description.md: the repo is private, so they load from the site.
mkdirSync(join(outDir, "hub"), { recursive: true });
for (const f of readdirSync(join(root, "assets/hub")).filter((f) => f.endsWith(".png"))) {
  copyFileSync(join(root, "assets/hub", f), join(outDir, "hub", f));
}
console.log(`built ${join(outDir, "index.html")} v${version} (${(page.length / 1024).toFixed(0)} KiB)`);
