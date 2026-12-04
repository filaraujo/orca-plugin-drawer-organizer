# Drawer Organizer (OrcaSlicer plugin)

Design cabinet drawer inserts inside OrcaSlicer, split them into tiles that fit your printer bed, and export the tiles as STLs.

**Try it in your browser:** <https://drawer-organizer.exact-fit.workers.dev/>. It's the same app, no OrcaSlicer needed. Designs and settings stay in that browser, and an export downloads a zip.

The repo was `orca-plugin-drawer-insert`; the plugin still installs as `drawer_insert` and shows a **Drawer Insert** tab, so saved designs stay where they are.

## Requirements

- OrcaSlicer 2.5 or later, with the Python plugin system (alpha). Tested on 2.5.x, on Windows.
- An internet connection: the plugin loads the app from <https://drawer-organizer.exact-fit.workers.dev/>.

## Install

Install **Drawer Insert Generator** from OrcaSlicer's plugin hub, restart OrcaSlicer, and open the **Drawer Insert** tab in the top bar. To update, update it from the hub. Saved designs are kept.

The plugin is a small Python shim. Its tab loads the app from the hosted site, which updates on every deploy, so the app is always the latest. Python keeps your designs and settings in the plugin's own storage folder (`<plugin storage>/designs/<id>.json` and `settings.json`), so they survive restarts and updates and need no permission. Exports are a zip download, which lands in your Downloads folder.

If the app can't be reached, the tab says so and offers *Try again*. If the installed plugin is too old for the app, the app says to update the plugin from the hub.

## Use

1. **Home**: start a new design from the drawer's inner width, depth and height, or from an example (cutlery tray, spice rows, bits and drivers, desk stationery, junk drawer). Saved designs are listed here. Settings holds the defaults for new designs.
2. **Plan**: slice compartments from the edges, drag dividers, and set divider heights and finger notches. Undo and redo work as usual.
3. **3D**: check the model and its tiles, exploded or assembled.
4. **Tiles**: the design is split automatically to fit the bed. Add or move seams by hand if you want to.
5. **Export**: pick the tiles (and the assembly map or design file), and they download as one zip, each tile its own STL, ready to slice.

Designs autosave.

## Parameters

All sizes are in mm. Settings → defaults apply to new designs; each design keeps its own copy.

| Parameter | Default | What it does |
|---|---|---|
| Drawer W × D × H | — | The drawer's inner size. |
| Clearance X / Y / Z | 1 / 1.5 / 2 | Gap to the drawer on each side (X, Y) and below its top (Z). |
| Bed W × D | 256 × 256 | The printable bed, used to split the insert into tiles. |
| Bed margin | 5 | Space kept free on every bed edge for brim, skirt and purge. |
| Tile gap | 0.2 | Gap between neighbouring tiles at a seam. |
| Wall | 1.6 | Outer wall thickness. |
| Floor | 1.2 | Floor thickness. |
| Corner radius | 3 | Radius of the outer corners. |
| Divider height | auto | Height of dividers without their own override. Auto stops them *divider drop* below the wall top. |
| Divider drop | 5 | How far below the wall top auto-height dividers stop. |
| Finger notch | 25 wide, ½ depth | Notch cut into dividers that have notches turned on. |
| Junction | round 2 | Finish where dividers meet walls: none, chamfer or round. |
| Scoop | 0 (off) | Radius of the cove between the floor and the walls, for easy pick-up. |
| Top edge | none 0.6 | Finish on the top edges of walls and dividers. |

<!-- Screenshots: add Home, Plan, 3D and Export captures under docs/ and link them here. -->

## How it's built

One app runs in three modes: on the hosted site, locally from a checkout, and in OrcaSlicer through the plugin.

- **`src/core`**: a pure generator, `generate(design) → { tiles, seams, warnings }`, running on [manifold-3d](https://github.com/elalish/manifold) (WASM). It has no DOM or host dependencies, and it's what the tests cover: `generate()`, design load/save (`loadDesign`, `loadDefaults`), the editor's undo history (`createHistory`), and the app's pure helpers (tile estimate, divider placement, split planning, export file names, example templates, the view's shared camera, its Plan/3D state and exploded tiles, the Design tab's section summaries and field errors).
- **`src/app`**: the UI (HTML/TS): Home (new design, examples from `src/templates`, saved designs, Settings) and the Editor (plan, inspector, tiles, export). It runs the core in the browser and asks its host (`bridge.ts`) for saved designs and settings.
- **`src/web`**: the app's entry and its host, in the page. Exports are one zip download (`zip.ts`), *Open design file…* is a file input. Designs and settings live in `localStorage`, unless OrcaSlicer put `window.orca` on the page: then they go to the plugin's Python (`orca.ts`). `hello` checks the plugin's `bridgeVersion` first; on a mismatch the app says to update the plugin and stores nothing through it.
- **`host/drawer_insert.py`**: the plugin, a one-file Python shim. It adds the top-bar **Drawer Insert** tab (Pages capability) on a small inline page that moves to the app's URL once it answers, and answers only `hello` and the design and settings requests, in the plugin's storage folder. No dialogs, no file writes outside its storage.
- **`scripts/build-web.mjs`**: bundles the app and the WASM into one HTML page, `dist/web/index.html` (stamping `package.json`'s version into it). That's what the site serves and what `npm run serve` serves locally.
- **`scripts/build.mjs`**: fills the app's URL (`scripts/app-url.mjs`) and the version into the shim and writes `dist/drawer_insert/drawer_insert.py`.

Notes on the Orca platform (v2.5.x, alpha plugin API), from the #71 spike on Windows:
- Page HTML must be an inline string, and an inline page has no `localStorage`. A remote page the tab navigates to keeps `window.orca`, and has working storage, downloads and file inputs. Iframes were unreliable, so the tab navigates.
- Messages are JSON only.
- Whoever can deploy the Worker controls code that talks to the plugin's Python, so the bridge only reads and writes design and settings JSON in the plugin's storage folder.

## Develop

```sh
npm install
npm test            # vitest: the core in Node
npm run typecheck
npm run test:host   # Python shim smoke test (stub orca module; PYTHON=… to pick the interpreter)
npm run build       # → dist/drawer_insert/drawer_insert.py, the plugin (`-- --app-url <url>` loads the app from elsewhere)
npm run build:web   # → dist/web/index.html, the app (one file; deploy.yml deploys it to Cloudflare Workers from main)
npm run serve       # build:web, then serve it at http://127.0.0.1:8765/: the app run locally, no hosted site needed
npm run test:web    # build:web, then drive it in headless Chrome, with browser storage and with a fake plugin: example → autosave → export (CHROME=… to pick the browser)
npm run preview     # build:web, then open dist/preview.html in a browser with a fake plugin (sample designs, in memory; `-- --no-open` only writes it)
npm run profile     # generate() ms per template × finish setting (-- --runs N, -- --phases [setting])
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown.

### Run in OrcaSlicer against a local app (Windows)

```sh
npm run serve                                                  # the app at http://127.0.0.1:8765/
npm run install-plugin -- --app-url http://127.0.0.1:8765/     # copies to %APPDATA%\OrcaSlicer\orca_plugins\drawer_insert\
```

Or keep the plugin as it is and start OrcaSlicer with `DRAWER_INSERT_APP_URL=http://127.0.0.1:8765/` set: it overrides the plugin's URL (an http(s) URL only; anything else is ignored). Rebuild with `npm run build:web` and reload the tab to see a change.

Use `install-plugin` **or** an install from the hub or from file, not both: two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed copy for you. Then restart OrcaSlicer. Designs stay in the plugin's storage, keyed `drawer_insert`, whichever way it was installed.

## Release

`package.json`'s version is the only version (see `AGENTS.md` › Version). It is always plain `X.Y.Z`: there are no prereleases, and each release is the tag `vX.Y.Z` on `main`. Releases ship as the single `drawer_insert.py`, published to the OrcaSlicer plugin hub; the app itself ships on every push to `main` (deploy.yml).

1. Merge the PRs. Each `feat`, `fix` or `perf` PR has already bumped the version and added its line to `CHANGELOG.md`.
2. Tag `main` with that version and push the tag:
   ```sh
   v=v$(node -p "require('./package.json').version") && git tag "$v" && git push origin "$v"
   ```
3. The **Release** workflow checks that the tag is on `main` and matches `package.json`, runs the checks, builds the plugin, and publishes a GitHub Release with `drawer_insert.py` attached and that version's `CHANGELOG.md` section as its notes.

CI also builds `drawer_insert.py` on every PR and push and uploads it as a workflow artifact.

## License

[MIT](LICENSE)
