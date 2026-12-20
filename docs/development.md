# Development

Architecture and layout: [architecture.md](architecture.md).

## Scripts

```sh
npm install
npm test            # vitest: the core in Node (a sample of the randomized sweeps, no time budgets)
FUZZ_FULL=1 PERF=1 npm test  # the full suite: every sweep at full size, plus the time budgets (nightly.yml runs it)
npm run typecheck
npm run lint        # eslint-plugin-react-hooks (and the React Compiler's rules) over src/app and the .tsx stories (docs/adr/0031)
npm run test:host   # Python shim smoke test (stub orca module; PYTHON=… to pick the interpreter)
npm run build       # → dist/drawer-organizer/drawer-organizer_any.py, the plugin (`-- --app-url <url>` loads the app from elsewhere)
npm run build:web   # → dist/web (a page per route, the app's hashed files under /assets) and dist/worker; deploy.yml deploys them to Cloudflare Workers from main
npm run serve       # build:web, then wrangler dev at http://127.0.0.1:8765/: the site and its Worker routes as deployed, no hosted site needed
npm run test:web    # build:web, then drive it in Playwright's headless Chromium (once: `npx playwright install chromium`), with browser storage and with a fake plugin: example → autosave → export, then free pieces: wall drags and a drawer resize (CHROME=… to pick the browser)
npm run dev         # vite dev server with hot reload at http://localhost:5173/; accounts work while `npx wrangler dev` runs (below), else signed out
npm run dev:plugin  # the same, as OrcaSlicer's tab: a fake plugin with sample designs, in memory (a reload starts them over)
npm run guide-images  # redraw the user guide's pictures in docs/guide/img with tsx scripts/guide/main.ts (CI checks them with -- --check)
npm run icons       # redraw assets/icon.svg, icon-512.png (the hub listing) and favicon.svg from src/app/appmark.ts (needs Chrome)
npm run profile     # generate() ms per template × finish setting, with tsx scripts/profile/main.ts (-- --runs N, -- --phases [setting])
npm run storybook   # dev only: the plan scenarios (stories/plan, from test/scenarios) and the app's views in each state (stories/views), to check by eye (docs/adr/0019, 0029); @storybook/react-vite, a story renders its components; never deployed
npm run test:stories # the Splits and Merges stories' play functions, headless in Chromium (docs/adr/0020); once: npx playwright install chromium
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown; it runs only under `PERF=1` (CI runs it in a step of its own).

## Accounts locally

```sh
npm run build:web
npx wrangler d1 migrations apply drawer-organizer --local
npx wrangler dev        # the app and the Worker at http://localhost:8787/
```

Sign-in needs a provider's app and its secrets: put them in `.dev.vars` (`GOOGLE_CLIENT_ID=…`; never committed), with the redirect URI `http://localhost:8787/auth/<provider>/callback` registered at the provider. The Worker reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`; in production they are set with `npx wrangler secret put <NAME>`. A provider without both is off.

## Run in OrcaSlicer against a local app (Windows)

```sh
npm run serve                                                  # the app at http://127.0.0.1:8765/
npm run install-plugin -- --app-url http://127.0.0.1:8765/     # copies to %APPDATA%\OrcaSlicer\orca_plugins\drawer_insert\
```

Or keep the plugin as it is and start OrcaSlicer with `DRAWER_INSERT_APP_URL=http://127.0.0.1:8765/` set: it overrides the plugin's URL (an http(s) URL only; anything else is ignored). Rebuild with `npm run build:web` and reload the tab to see a change.

Use `install-plugin` **or** an install from the hub or from file, not both: each copy adds its own tab, and two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed `drawer_insert.py` or `drawer-organizer_any.py` for you. Then restart OrcaSlicer. Orca keys a hand-installed plugin's storage by its file name, so `install-plugin` installs it as `drawer_insert.py` and designs stay keyed `drawer_insert`; a copy installed from file as `drawer-organizer_any.py` gets its own storage, and a hub copy is keyed by its hub id. The first time such a copy runs with empty storage, it copies the designs and settings from the old `drawer_insert` storage, once; the old storage is left as it was. Remove the old plugin afterwards so there's one tab.
