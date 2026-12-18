import { transformAsync } from "@babel/core";
import { build } from "esbuild";
import { copyFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_URL } from "./app-url.mjs";
import { guidePages } from "./guide-pages.mjs";
import { guidePath, guideStatic, headTags, homeStatic, robots, sitemap } from "./seo.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "web");
const guide = guidePages(join(root, "docs", "guide"));

// The React Compiler is a Babel plugin (ADR 0031): it memoises the app's components, so they need no memo or useCallback.
// It keeps the TSX as it is and esbuild compiles that, with the automatic JSX runtime tsconfig.json sets.
const reactCompiler = {
  name: "react-compiler",
  setup(b) {
    b.onLoad({ filter: /[\\/]src[\\/]app[\\/].*\.tsx$/ }, async ({ path }) => {
      const { code } = await transformAsync(readFileSync(path, "utf8"), {
        filename: path,
        babelrc: false,
        configFile: false,
        parserOpts: { plugins: ["jsx", "typescript"] },
        plugins: ["babel-plugin-react-compiler"],
      });
      return { contents: code, loader: "tsx" };
    });
  },
};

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
  plugins: [reactCompiler],
  define: { __APP_VERSION__: JSON.stringify(version), __GUIDE__: JSON.stringify(guide) },
  logLevel: "warning",
});
const js = bundle.outputFiles[0].text.replaceAll("</script", "<\\/script");

const html = readFileSync(join(root, "src/app/index.html"), "utf8");
for (const marker of ["<!--HEAD-->", "<!--STATIC-->", "/*BUNDLE*/"]) if (!html.includes(marker)) throw new Error(`index.html is missing the ${marker} marker`);
const render = (head, content) =>
  html
    .replace("<!--HEAD-->", () => head)
    .replace("<!--STATIC-->", () => content)
    .replace("/*BUNDLE*/", () => js);
const meta = JSON.parse(readFileSync(join(root, "src/app/pagemeta.json"), "utf8"));
const linked = guidePages(join(root, "docs", "guide"), (src) => `/guide/${src}`);
const page = render(headTags(meta.home, "", DEFAULT_APP_URL), homeStatic(meta.home, linked));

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
// Each guide page is the same app with its own <head> and content, so it can be found and previewed
// on its own; Workers assets serve guide.html at /guide and guide/faq.html at /guide/faq.
mkdirSync(join(outDir, "guide"), { recursive: true });
for (const p of linked) {
  const path = guidePath(p.slug);
  writeFileSync(join(outDir, `${path}.html`), render(headTags(meta.guide[p.slug], path, DEFAULT_APP_URL), guideStatic(p, linked)));
}
cpSync(join(root, "docs/guide/img"), join(outDir, "guide/img"), { recursive: true });
copyFileSync(join(root, "assets/og.png"), join(outDir, "og.png"));
writeFileSync(join(outDir, "sitemap.xml"), sitemap(["", ...linked.map((p) => guidePath(p.slug))], DEFAULT_APP_URL));
writeFileSync(join(outDir, "robots.txt"), robots(DEFAULT_APP_URL));
// The site's icons (npm run icons draws them), linked from every page's <head>.
copyFileSync(join(root, "assets/favicon.svg"), join(outDir, "favicon.svg"));
copyFileSync(join(root, "assets/icon-512.png"), join(outDir, "apple-touch-icon.png"));
console.log(`built ${join(outDir, "index.html")} v${version} (${(page.length / 1024).toFixed(0)} KiB)`);
