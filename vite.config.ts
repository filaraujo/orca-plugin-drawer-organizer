import { join } from "node:path";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, type UserConfig } from "vite";
import pkg from "./package.json" with { type: "json" };
import { guidePages } from "./scripts/guide-pages.mjs";

const root = import.meta.dirname;
export const GUIDE_DIR = join(root, "docs", "guide");

/**
 * What every build of the app shares (ADR 0032), Storybook's too: React components go through the
 * React Compiler (ADR 0031), the CSS through Tailwind (ADR 0033), Home shows the version and the Guide its pages. `imageUrl` names a guide
 * picture by its URL; without one the pictures are inlined.
 */
export const appShared = (imageUrl?: (src: string) => string): UserConfig => ({
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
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

// A function, so importing this file (build-web.mjs, Storybook, tests) renders nothing until a config is asked for.
export default defineConfig(() => appConfig());
