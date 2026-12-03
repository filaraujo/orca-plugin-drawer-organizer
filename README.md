# Drawer Organizer (OrcaSlicer plugin)

The repo was `orca-plugin-drawer-insert`; the plugin still installs as `drawer_insert` and shows a **Drawer Insert** tab, so saved designs stay where they are.

Design cabinet drawer inserts, split them into tiles that fit your bed, and export STLs. See issue #1 for the spec.

## How it's built

- **`src/core`**: a pure generator, `generate(design) → { tiles, seams, warnings }`, running on [manifold-3d](https://github.com/elalish/manifold) (WASM). It has no DOM or host dependencies, and it's what the tests cover: `generate()`, design load/save (`loadDesign`, `loadDefaults`), the editor's undo history (`createHistory`), and the app's pure helpers (tile estimate, divider placement, split planning, export file names, example templates, the view's shared camera, its Plan/3D state and exploded tiles, the Design tab's section summaries and field errors).
- **`src/app`**: the tab UI (HTML/TS): Home (new design, examples from `src/templates`, saved designs, Settings) and the Editor (plan, inspector, tiles, export). It runs the core in the browser and talks to the host via `orca.postMessage` / `orca.onMessage`, using request/response with ids.
- **`host/drawer_insert.py`**: the thin Python host. It adds a top-bar **Drawer Insert** tab (Pages capability), shows the folder picker and Open dialog (Win32 via ctypes; Orca's Python has no tkinter), writes exported files, and keeps designs (`<plugin storage>/designs/<id>.json`, autosaved), Settings (the defaults for new designs) and export folders (`settings.json`) in the plugin's storage folder. Every Orca API call lives here.
- **`scripts/build.mjs`**: bundles the app and the WASM into one HTML page, embeds it base64 in the host, stamps `package.json`'s version into the plugin header and the app, and writes a single-file plugin to `dist/drawer_insert/drawer_insert.py`.

Notes on the Orca platform (v2.5.x, alpha plugin API):
- Page HTML must be an inline string, so the WASM is embedded rather than fetched.
- Messages are JSON only, so STL bytes travel as base64.
- No file dialogs are exposed. The folder picker uses the Win32 `SHBrowseForFolderW`.

## Develop

```sh
npm install
npm test            # vitest: the core in Node
npm run typecheck
npm run test:host     # Python host smoke test (stub orca module)
npm run build       # → dist/drawer_insert/drawer_insert.py (+ dist/page.html for browser debugging)
npm run preview     # build, then open dist/preview.html in a browser with a fake Orca (sample designs, in memory; `-- --no-open` only writes it)
npm run profile     # generate() ms per template × finish setting (-- --runs N, -- --phases [setting])
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown.

## Install into OrcaSlicer (Windows)

```sh
npm run install-plugin   # copies to %APPDATA%\OrcaSlicer\orca_plugins\drawer_insert\
```

Use this **or** Orca's *install from file*, not both: two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed copy for you.

Then restart OrcaSlicer. Accept the permission prompt, and open the **Drawer Insert** tab in the top bar.

## License

MIT
