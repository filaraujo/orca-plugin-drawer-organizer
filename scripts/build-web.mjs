import { build } from "esbuild";
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_URL } from "./app-url.mjs";
import { guidePages } from "./guide-pages.mjs";
import { reactCompiler } from "./react-compiler.mjs";
import { headTags, homeStatic, robots, sitemap } from "./seo.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "web");
const guide = guidePages(join(root, "docs", "guide"));

const bundle = await build({
  entryPoints: [join(root, "src/web/main.ts")],
  bundle: true,
  write: false,
  // Components import their CSS (#424): esbuild writes it as a second output, which needs an outdir.
  outdir: join(root, "node_modules", ".cache", "build-web", "app"),
  format: "iife",
  platform: "browser",
  target: "es2022",
  minify: true,
  loader: { ".wasm": "binary" },
  external: ["node:module"],
  plugins: [reactCompiler],
  define: { __APP_VERSION__: JSON.stringify(version), __GUIDE__: JSON.stringify(guide) },
  logLevel: "warning",
});
const output = (ext) => {
  const file = bundle.outputFiles.find((f) => f.path.endsWith(ext));
  if (!file) throw new Error(`build-web: the app bundle has no ${ext} output`);
  return file.text;
};
const js = output(".js").replaceAll("</script", "<\\/script");
const css = output(".css").replaceAll("</style", "<\\/style");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
for (const marker of ["<!--HEAD-->", "<!--STATIC-->", "/*STYLE*/", "/*BUNDLE*/"]) if (!html.includes(marker)) throw new Error(`index.html is missing the ${marker} marker`);
const render = (head, content) =>
  html
    .replace("<!--HEAD-->", () => head)
    .replace("<!--STATIC-->", () => content)
    .replace("/*STYLE*/", () => css)
    .replace("/*BUNDLE*/", () => js);
const linked = guidePages(join(root, "docs", "guide"), (src) => `/guide/${src}`);

// Every route is a page a visitor can land on (#397): src/app/pages renders each one's content as the
// app draws it, with its title and description from pagemeta.json. Built for Node, react and the rest
// left to node_modules, then imported.
const prerenderFile = join(root, "node_modules", ".cache", "build-web", "prerender.mjs");
await build({
  entryPoints: [join(root, "src/app/pages/prerender.tsx")],
  bundle: true,
  format: "esm",
  platform: "node",
  target: "node20",
  packages: "external",
  loader: { ".wasm": "binary" },
  outfile: prerenderFile,
  define: { __APP_VERSION__: JSON.stringify(version), __GUIDE__: JSON.stringify(linked) },
  logLevel: "warning",
});
const { landingPages } = await import(`${pathToFileURL(prerenderFile).href}?${Date.now()}`);
const pages = landingPages();
const meta = JSON.parse(readFileSync(join(root, "src/app/pagemeta.json"), "utf8"));
const page = render(headTags(meta.home, "", DEFAULT_APP_URL), homeStatic(meta.home, linked));

// `?raw` imports a file as text, the way Vite and Vitest read it (src/worker/pages.ts takes the app's tokens so).
const raw = {
  name: "raw",
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (args) => {
      if (!args.path.startsWith(".")) throw new Error(`build-web: only relative ?raw imports are supported, not ${args.path}`);
      return { path: join(args.resolveDir, args.path.slice(0, -"?raw".length)), namespace: "raw" };
    });
    b.onLoad({ filter: /.*/, namespace: "raw" }, (args) => ({ contents: readFileSync(args.path, "utf8"), loader: "text" }));
  },
};

const worker = await build({
  entryPoints: [join(root, "src/worker/index.ts")],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  target: "es2022",
  conditions: ["worker", "browser"],
  plugins: [raw],
  logLevel: "warning",
});
const workerDir = join(root, "dist", "worker");
mkdirSync(workerDir, { recursive: true });
writeFileSync(join(workerDir, "index.js"), worker.outputFiles[0].text);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "index.html"), page);
// Every other route is the same app with its own <head> and content, so it can be found and previewed
// on its own; Workers assets serve guide.html at /guide, guide/faq.html at /guide/faq and
// settings/devices.html at /settings/devices.
for (const p of pages.filter((p) => p.path)) {
  mkdirSync(dirname(join(outDir, p.path)), { recursive: true });
  writeFileSync(join(outDir, `${p.path}.html`), render(headTags(p.meta, p.path, DEFAULT_APP_URL), p.html));
}
cpSync(join(root, "docs/guide/img"), join(outDir, "guide/img"), { recursive: true });
copyFileSync(join(root, "assets/og.png"), join(outDir, "og.png"));
writeFileSync(join(outDir, "sitemap.xml"), sitemap(pages.map((p) => p.path), DEFAULT_APP_URL));
writeFileSync(join(outDir, "robots.txt"), robots(DEFAULT_APP_URL));
// The site's icons (npm run icons draws them), linked from every page's <head>.
copyFileSync(join(root, "assets/favicon.svg"), join(outDir, "favicon.svg"));
copyFileSync(join(root, "assets/icon-512.png"), join(outDir, "apple-touch-icon.png"));
console.log(`built ${join(outDir, "index.html")} v${version} (${(page.length / 1024).toFixed(0)} KiB)`);
