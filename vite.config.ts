import { join } from "node:path";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin, type UserConfig } from "vite";
import pkg from "./package.json" with { type: "json" };
import { guidePages } from "./scripts/build/guide-pages.ts";

const root = import.meta.dirname;
export const GUIDE_DIR = join(root, "docs", "guide");

/**
 * What every build of the app shares (ADR 0032), Storybook's too: React components go through the
 * React Compiler (ADR 0031), Tailwind styles them (ADR 0033), Home shows the version and the Guide its pages. `imageUrl` names a guide
 * picture by its URL; without one the pictures are inlined.
 */
export const appShared = (imageUrl?: (src: string) => string): UserConfig => ({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __GUIDE__: JSON.stringify(guidePages(GUIDE_DIR, imageUrl)) },
});

/**
 * The site's app, from `src/app/index.html` to `dist/web` (scripts/build/web.mjs runs it and then
 * writes each route's page). One script, no lazy chunks: a deploy replaces every asset, so a tab
 * opened before it couldn't load a chunk it asked for later.
 */
export const appConfig = (imageUrl?: (src: string) => string): UserConfig => ({
  ...appShared(imageUrl),
  root: join(root, "src", "app"),
  publicDir: false,
  logLevel: "warn",
  build: {
    outDir: join(root, "dist", "web"),
    emptyOutDir: true,
    target: "es2022",
    // The WASM is fetched from its URL, so it stays a file of its own however small it gets.
    assetsInlineLimit: (file) => (file.endsWith(".wasm") ? false : undefined),
    rolldownOptions: { output: { codeSplitting: false } },
    // The one script is the whole app, by design: about 1.4 MB.
    chunkSizeWarningLimit: 2048,
  },
});

/** What `wrangler.jsonc` runs the Worker first for; the dev server sends them to `wrangler dev`. */
const WORKER_ROUTES = ["/api", "/auth", "/link", "/privacy"];

/**
 * The page on the dev server. It is served from src/app, so its `../web/` scripts, outside that root,
 * are named by file path. With `fakePlugin`, src/web/fakeplugin-dev.ts goes ahead of the app's script, so
 * the app starts as in OrcaSlicer's tab. Neither runs in a build: the fake plugin never reaches the site.
 */
const devPage = (fakePlugin: boolean): Plugin => ({
  name: "dev-page",
  apply: "serve",
  // Every page is the app, as the Worker's assets serve it: /guide is the page, not src/app/guide.ts.
  // The Worker's own routes (WORKER_ROUTES) go on to the proxy.
  configureServer: (server) =>
    void server.middlewares.use((req, _res, next) => {
      const path = req.url ?? "/";
      const worker = WORKER_ROUTES.some((r) => path === r || path.startsWith(`${r}/`) || path.startsWith(`${r}?`));
      if (req.headers["sec-fetch-dest"] === "document" && !worker && !path.startsWith("/@")) req.url = "/index.html";
      next();
    }),
  transformIndexHtml: {
    order: "pre",
    handler: (html) => {
      const app = '<script type="module" src="../web/main.ts"></script>';
      if (!html.includes(app)) throw new Error("src/app/index.html no longer loads ../web/main.ts, as vite.config.ts expects");
      const script = (file: string) => `<script type="module" src="/@fs/${normalizePath(join(root, "src", "web", file)).replace(/^\//, "")}"></script>`;
      // No analytics from a dev server: the Google Tag Manager snippet goes.
      const page = html.replace(/<script>\s*window\.dataLayer[\s\S]*?<\/script>\s*<script async src="https:\/\/www\.googletagmanager\.com[^"]*"><\/script>\n?/, "");
      if (page.includes("googletagmanager")) throw new Error("src/app/index.html's Google Tag Manager snippet changed: vite.config.ts can't take it out of the dev page");
      return page.replace(app, () => (fakePlugin ? `${script("fakeplugin-dev.ts")}\n` : "") + script("main.ts"));
    },
  },
});

// A function, so importing this file (scripts/build/web.mjs, Storybook, tests) renders nothing until a config is asked for.
// `vite` is the dev server: `npm run dev`, and `npm run dev:plugin` (--mode plugin) with the fake plugin.
// The account routes go to the Worker under `wrangler dev` at its default address (docs/development.md);
// when it isn't running they fail, and the app carries on signed out.
export default defineConfig(({ mode }) => {
  const app = appConfig();
  const worker = "http://localhost:8787";
  return {
    ...app,
    logLevel: "info",
    plugins: [...(app.plugins ?? []), devPage(mode === "plugin")],
    server: { host: "localhost", proxy: Object.fromEntries(WORKER_ROUTES.map((r) => [`^${r}(/|\\?|$)`, worker])) },
  };
});
