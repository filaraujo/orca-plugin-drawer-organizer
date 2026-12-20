// The site (ADR 0032): three Vite builds, then a page per route.
//   1. The app, src/app/index.html → dist/web: the page, one script, its CSS and the WASM, hashed under /assets.
//   2. The prerender (SSR) of src/app/pages/prerender.tsx, imported here to draw each route's <head> and content.
//   3. The Worker, src/worker/index.ts → dist/worker/index.js, which wrangler.jsonc deploys.
// Then every route gets Vite's index.html with its own <head> and content, plus the sitemap, robots.txt and icons.
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import { appConfig, appShared } from "../../vite.config.ts";
import { FAVICON } from "../../src/app/appmark.ts";
import { DEFAULT_APP_URL } from "./app-url.ts";
import { robots, sitemap } from "./seo.mjs";

// Vite keeps a NODE_ENV it finds set, and Vitest sets "test": the site always gets React's production build.
process.env.NODE_ENV = "production";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outDir = join(root, "dist", "web");

// The guide's pictures, hashed like Vite's assets: the app's guide and the built guide pages both link these.
const imgDir = join(root, "docs", "guide", "img");
const pictures = new Map(
  readdirSync(imgDir).map((f) => {
    const hash = createHash("sha256").update(readFileSync(join(imgDir, f))).digest("hex").slice(0, 8);
    return [`img/${f}`, { from: join(imgDir, f), url: `/assets/${basename(f, extname(f))}-${hash}${extname(f)}` }];
  }),
);
const pictureUrl = (src) => {
  const p = pictures.get(src);
  if (!p) throw new Error(`the guide links ${src}, which docs/guide/img doesn't have`);
  return p.url;
};

await build({ ...appConfig(pictureUrl), configFile: false });

const prerenderDir = join(root, "node_modules", ".cache", "build-web");
await build({
  ...appShared(pictureUrl),
  configFile: false,
  root,
  logLevel: "warn",
  build: { ssr: join(root, "src/app/pages/prerender.tsx"), outDir: prerenderDir, emptyOutDir: true, target: "node20" },
});
const { landingPages } = await import(`${pathToFileURL(join(prerenderDir, "prerender.js")).href}?${Date.now()}`);

await build({
  configFile: false,
  root,
  logLevel: "warn",
  ssr: { target: "webworker", noExternal: true, resolve: { conditions: ["worker", "browser"], externalConditions: ["worker", "browser"] } },
  build: {
    ssr: join(root, "src/worker/index.ts"),
    outDir: join(root, "dist", "worker"),
    emptyOutDir: true,
    target: "es2022",
    rolldownOptions: { output: { entryFileNames: "index.js", codeSplitting: false } },
  },
});

const html = readFileSync(join(outDir, "index.html"), "utf8");
for (const marker of ["<!--HEAD-->", "<!--STATIC-->"]) if (!html.includes(marker)) throw new Error(`index.html is missing the ${marker} marker`);
const render = (head, content) => html.replace("<!--HEAD-->", () => head).replace("<!--STATIC-->", () => content);

// Every route is a page a visitor can land on (#397), with its title and description from pagemeta.json
// and its content as the app draws it. Workers assets serve guide.html at /guide, guide/faq.html at
// /guide/faq and settings/devices.html at /settings/devices.
const pages = landingPages(DEFAULT_APP_URL);
for (const p of pages) {
  const file = join(outDir, `${p.path || "index"}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, render(p.head, p.html));
}
for (const { from, url } of pictures.values()) copyFileSync(from, join(outDir, url));
// Their old addresses too, which the built guide pages linked before Vite: a search engine may still ask.
cpSync(imgDir, join(outDir, "guide", "img"), { recursive: true });
copyFileSync(join(root, "assets/og.png"), join(outDir, "og.png"));
writeFileSync(join(outDir, "sitemap.xml"), sitemap(pages.map((p) => p.path), DEFAULT_APP_URL));
writeFileSync(join(outDir, "robots.txt"), robots(DEFAULT_APP_URL));
// The site's icons, linked from every page's <head>: the favicon drawn from src/app/appmark.ts.
writeFileSync(join(outDir, "favicon.svg"), FAVICON);
copyFileSync(join(root, "assets/icon-512.png"), join(outDir, "apple-touch-icon.png"));
console.log(`built ${outDir} v${version}: ${pages.length} pages`);
