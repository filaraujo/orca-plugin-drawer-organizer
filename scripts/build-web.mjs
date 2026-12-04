// The hosted web app (Cloudflare Workers, deploy.yml): the same page as the
// plugin (src/app/index.html, app bundle and manifold WASM inline), started
// from src/web/main.ts, which answers the host's requests in the browser.
// Writes dist/web/index.html: one file, so it works under any base path and
// fetches nothing.
// The esbuild options match scripts/build.mjs; keep the two in step.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "web");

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
  // As in build.mjs: the wasm bytes are passed in, so this base is never fetched.
  define: { "import.meta.url": JSON.stringify("file:///drawer-insert/"), __APP_VERSION__: JSON.stringify(version) },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text.replaceAll("</script", "<\\/script");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
const page = html.replace("/*BUNDLE*/", () => js);
if (page === html) throw new Error("index.html is missing the /*BUNDLE*/ marker");

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), page);
console.log(`built ${join(outDir, "index.html")} v${version} (${(page.length / 1024).toFixed(0)} KiB)`);
