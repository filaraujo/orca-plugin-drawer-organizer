import { join } from "node:path";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, normalizePath, type Plugin, type UserConfig } from "vite";
import pkg from "./package.json" with { type: "json" };
import { guidePages } from "./scripts/guide-pages.mjs";

const root = import.meta.dirname;
export const GUIDE_DIR = join(root, "docs", "guide");

/**
 * What every build of the app shares (ADR 0032), Storybook's too: React components go through the
 * React Compiler (ADR 0031), Home shows the version and the Guide its pages. `imageUrl` names a guide
 * picture by its URL; without one the pictures are inlined.
 */
export const appShared = (imageUrl?: (src: string) => string): UserConfig => ({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] })],
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __GUIDE__: JSON.stringify(guidePages(GUIDE_DIR, imageUrl)) },
});

/**
 * The site's app, from `src/app/index.html` to `dist/web` (scripts/build-web.mjs runs it and then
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

/**
 * The page on the dev server. It is served from src/app, so its `../web/` scripts, outside that root,
 * are named by file path. With `fakeHost`, src/web/fakehost-dev.ts goes ahead of the app's script, so
 * the app starts as in OrcaSlicer's tab. Neither runs in a build: the fake host never reaches the site.
 */
const devPage = (fakeHost: boolean): Plugin => ({
  name: "dev-page",
  apply: "serve",
  // Every page is the app, as the Worker's assets serve it: /guide is the page, not src/app/guide.ts.
  configureServer: (server) =>
    void server.middlewares.use((req, _res, next) => {
      if (req.headers["sec-fetch-dest"] === "document" && !req.url?.startsWith("/@")) req.url = "/index.html";
      next();
    }),
  transformIndexHtml: {
    order: "pre",
    handler: (html) => {
      const app = '<script type="module" src="../web/main.ts"></script>';
      if (!html.includes(app)) throw new Error("src/app/index.html no longer loads ../web/main.ts, as vite.config.ts expects");
      const script = (file: string) => `<script type="module" src="/@fs/${normalizePath(join(root, "src", "web", file)).replace(/^\//, "")}"></script>`;
      return html.replace(app, () => (fakeHost ? `${script("fakehost-dev.ts")}\n` : "") + script("main.ts"));
    },
  },
});

// A function, so importing this file (build-web.mjs, Storybook, tests) renders nothing until a config is asked for.
// `vite` is the dev server: `npm run dev`, and `npm run dev:plugin` (--mode plugin) with the fake host.
// The account routes go to the Worker under `wrangler dev` at its default address (docs/development.md);
// when it isn't running they fail, and the app carries on signed out.
export default defineConfig(({ mode }) => {
  const app = appConfig();
  const worker = "http://localhost:8787";
  return {
    ...app,
    logLevel: "info",
    plugins: [...(app.plugins ?? []), devPage(mode === "plugin")],
    server: { host: "localhost", proxy: { "/api": worker, "/auth": worker, "/link": worker } },
  };
});
