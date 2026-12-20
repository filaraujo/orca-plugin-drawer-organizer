# Vite for the app build

Status: accepted. Amends 0013, 0024, 0031. Issue: #425.

## Context

`scripts/build-web.mjs` (now `scripts/build/web.mjs`) was a hand-written build: three esbuild calls (app, prerender, Worker), string markers in `src/app/index.html`, and the React Compiler wired by `scripts/react-compiler.mjs`. Storybook and Vitest already run on Vite, so the compiler and the `define`s are set up twice. There is no dev server: a change to the app means a rebuild and a reload.

The output is one self-contained page (K5), from when the plugin carried the app. The plugin now loads the hosted URL ([ADR 0013](0013-host-bridge-and-plugin-packaging.md)), and since #426 every route is a page of its own, so the 2.4 MB app is written out 11 times: 24 MB in `dist/web`, with nothing shared in the browser's cache from one route to the next.

A trial build of `main` at 33726b4 with Vite 8 gave a 50 KB page, a 1.36 MB script and a 543 KB WASM file, and Home started in Chrome under `wrangler dev`.

## Decision

- **Vite builds the app**, from one `vite.config.ts` that holds the React Compiler setup and the `define`s. Storybook takes them from there. `scripts/react-compiler.mjs` goes, and so does esbuild as a direct dependency once the Node tools below no longer use it.
- **Many files, not one page.** The script, CSS, WASM and guide pictures are separate files with a hash in their name, shared by every route. The WASM is fetched from its URL; `initGeometry` still takes the bytes, so `src/core` doesn't change. This replaces K5.
- **One app script, no lazy chunks.** A deploy replaces every asset, so a tab opened before it would fail to load a chunk it asks for later. The WASM is fetched at startup for the same reason. manifold's `node:module` import leaves one tiny chunk that only Node asks for; that one is fine.
- **No long-lived cache header on `/assets/*`.** With `not_found_handling: single-page-application` a missing asset answers 200 with the app's HTML, and a `_headers` rule for `/assets/*` applies to that answer too. A request during a deploy could then keep HTML under a script's name for a year. The Workers default (`max-age=0, must-revalidate`) costs a 304 per file and can't go wrong this way.
- **Prerender is a second Vite build** (SSR) of `src/app/pages/prerender.tsx`. A post-build step writes each route's HTML from Vite's `index.html`, with the head and the content both rendered by React. `sitemap` and `robots` stay plain functions.
- **The Worker is a third Vite build** of `src/worker/index.ts`, to the same `dist/worker/index.js`. `wrangler.jsonc`, the D1 migrations and the two-job deploy ([ADR 0024](0024-ci-tests-and-deploy.md)) don't change.
- **`wrangler dev` replaces `scripts/serve.mjs`.** It serves `dist/web` under the real asset rules and runs the Worker's routes, so no route list is copied. Wrangler becomes a dev dependency, at the version the deploy uses.
- **`vite` dev replaces `scripts/preview.mjs`**, with hot reload: the plain app, and a mode that installs a fake plugin before the app starts. One TypeScript module is the only fake plugin, used by dev, the smoke tests and the stories. `/api`, `/auth` and `/link` are proxied to `wrangler dev` when it runs.
- **Node tools run with `tsx`**: `scripts/profile/main.ts` and `scripts/guide/main.ts`, with no bundling step. Node's own type stripping can't run them, because `src` imports `./x.js` for `x.ts`.
- **The plugin's build stays as it is** (`build.mjs`, `stamp.mjs`, `app-url.mjs`): it fills in a Python template and has no bundle.

## Considered options

- **Stay on esbuild.** It works and is fast, but per-component CSS (#424), hashed files and a dev server would each be more code of our own, beside a Vite setup the repo keeps anyway.
- **Vite with a single-file plugin.** Keeps K5, but nothing needs K5 any more, and it keeps the 11 copies.
- **`@cloudflare/vite-plugin`.** One dev server for the app and the Worker. But v2 doesn't read `wrangler.jsonc` (it stops with an error when it finds one), and Wrangler can't deploy what it builds: it needs `cloudflare.config.ts` and the `cf` CLI. That changes the deploy, the migrations and the job that holds the token, to save one small build. v1 reads `wrangler.jsonc`, but we would start on the old major version. Look again if Wrangler itself is being replaced.
- **`vite preview` instead of `wrangler dev`.** Doesn't know the Worker's routes or the asset rules, so the route list would stay copied.
- **`vite-node` instead of `tsx`.** Replaced by Vitest's module runner.

## Consequences

- The app's first load is several requests instead of one; later pages reuse the cached script and WASM.
- The built page no longer opens from `file://`. Use the dev server or `wrangler dev`.
- The smoke tests load the app from a server, not from a spliced HTML file.
- A request that lands in the middle of a deploy can get the new page with an old asset, or the reverse. A reload fixes it.
- The WASM as a file is not yet checked in a real OrcaSlicer tab. That check is part of the build's PR, before it merges.
- When the build moves, the same PR updates ADR 0013's "Built page" and "Pure core", K5 in the [inventory](../business-logic-inventory.md), `docs/architecture.md` and `docs/development.md`.
