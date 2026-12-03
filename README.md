# Drawer Organizer (OrcaSlicer plugin)

Design cabinet drawer inserts inside OrcaSlicer, split them into tiles that fit your printer bed, and export the tiles as STLs.

<!-- Once GitHub Pages is live (#64), add: **Try it in your browser:** <https://filaraujo.github.io/orca-plugin-drawer-organizer/>. It's the same app, no OrcaSlicer needed. Designs and settings stay in that browser, and an export downloads the files. -->

The repo was `orca-plugin-drawer-insert`; the plugin still installs as `drawer_insert` and shows a **Drawer Insert** tab, so saved designs stay where they are.

## Requirements

- OrcaSlicer 2.5 or later, with the Python plugin system (alpha). Tested on 2.5.x.
- Windows, macOS or Linux. The folder picker, the Open dialog and *Show export folder* use the system's own dialogs. On Linux they need `zenity` (GNOME and most desktops) or `kdialog` (KDE), and `xdg-open`. Without them the plugin still works, and exports go to the folder shown.

## Install

1. Download `drawer_insert.py` from the [latest release](https://github.com/filaraujo/orca-plugin-drawer-organizer/releases/latest).
2. In OrcaSlicer, open the Plugins dialog and choose *Install from file*, then pick `drawer_insert.py`.
3. Restart OrcaSlicer, accept the permission prompt, and open the **Drawer Insert** tab in the top bar.

The first export to a folder asks for permission to write there. Designs and settings live in the plugin's own storage folder and need no permission.

To update, install the new `drawer_insert.py` the same way. Saved designs are kept.

## Use

1. **Home**: start a new design from the drawer's inner width, depth and height, or from an example (cutlery tray, spice rows, bits and drivers, desk stationery, junk drawer). Saved designs are listed here. Settings holds the defaults for new designs.
2. **Plan**: slice compartments from the edges, drag dividers, and set divider heights and finger notches. Undo and redo work as usual.
3. **3D**: check the model and its tiles, exploded or assembled.
4. **Tiles**: the design is split automatically to fit the bed. Add or move seams by hand if you want to.
5. **Export**: choose a folder, and each tile is written as its own STL, ready to slice.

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

- **`src/core`**: a pure generator, `generate(design) → { tiles, seams, warnings }`, running on [manifold-3d](https://github.com/elalish/manifold) (WASM). It has no DOM or host dependencies, and it's what the tests cover: `generate()`, design load/save (`loadDesign`, `loadDefaults`), the editor's undo history (`createHistory`), and the app's pure helpers (tile estimate, divider placement, split planning, export file names, example templates, the view's shared camera, its Plan/3D state and exploded tiles, the Design tab's section summaries and field errors).
- **`src/app`**: the tab UI (HTML/TS): Home (new design, examples from `src/templates`, saved designs, Settings) and the Editor (plan, inspector, tiles, export). It runs the core in the browser and talks to the host via `orca.postMessage` / `orca.onMessage`, using request/response with ids.
- **`host/drawer_insert.py`**: the thin Python host. It adds a top-bar **Drawer Insert** tab (Pages capability), shows the folder picker and Open dialog (Win32 via ctypes on Windows, `osascript` on macOS, `zenity` or `kdialog` on Linux; Orca's Python has no tkinter), writes exported files, and keeps designs (`<plugin storage>/designs/<id>.json`, autosaved), Settings (the defaults for new designs) and export folders (`settings.json`) in the plugin's storage folder. Every Orca API call lives here.
- **`src/web`**: the GitHub Pages site's browser host. It answers the same requests as the Python host, in the page: designs and settings in `localStorage`, exports as downloads, *Open design file…* as a file input. There are no export folders on the web, so the app hides the folder button and *Show export folder*.
- **`scripts/build.mjs`**: bundles the app and the WASM into one HTML page, embeds it base64 in the host, stamps `package.json`'s version into the plugin header and the app, and writes a single-file plugin to `dist/drawer_insert/drawer_insert.py`.

Notes on the Orca platform (v2.5.x, alpha plugin API):
- Page HTML must be an inline string, so the WASM is embedded rather than fetched.
- Messages are JSON only, so STL bytes travel as base64.
- No file dialogs are exposed (`orca.host.ui` has message boxes, windows, panels, progress and notifications, but no pickers). The host shows the system's own: `SHBrowseForFolderW` and `GetOpenFileNameW` on Windows, AppleScript `choose folder` / `choose file` on macOS, `zenity` or `kdialog` on Linux. Orca grants a process by its program (the first argument, verbatim), so each is called by its bare name with an argument list (no shell). Those names, and the worker thread that waits for a dialog so Orca's main thread doesn't freeze, are declared with `orca.request_permissions(process=…, threading=True)`: Orca asks once, when the plugin is enabled.

## Develop

```sh
npm install
npm test            # vitest: the core in Node
npm run typecheck
npm run test:host   # Python host smoke test (stub orca module; PYTHON=… to pick the interpreter)
npm run build       # → dist/drawer_insert/drawer_insert.py (+ dist/page.html for browser debugging)
npm run build:web   # → dist/web/index.html, the GitHub Pages site (one file; pages.yml deploys it from main once the PAGES_ENABLED repo variable is true)
npm run test:web    # build:web, then drive it in headless Chrome: example → autosave → export (CHROME=… to pick the browser)
npm run preview     # build, then open dist/preview.html in a browser with a fake Orca (sample designs, in memory; `-- --no-open` only writes it)
npm run profile     # generate() ms per template × finish setting (-- --runs N, -- --phases [setting])
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown.

### Install a dev build

```sh
npm run install-plugin   # copies to <Orca data folder>/orca_plugins/drawer_insert/
```

Orca's data folder is `%APPDATA%\OrcaSlicer` on Windows, `~/Library/Application Support/OrcaSlicer` on macOS and `~/.config/OrcaSlicer` on Linux.

Use this **or** Orca's *install from file*, not both: two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed copy for you. Then restart OrcaSlicer.

## Release

`package.json`'s version is the only version (see `AGENTS.md` › Version). It is always plain `X.Y.Z`: there are no prereleases, and each release is the tag `vX.Y.Z` on `main`. Releases ship from GitHub as the single `drawer_insert.py`.

1. Merge the PRs. Each `feat`, `fix` or `perf` PR has already bumped the version and added its line to `CHANGELOG.md`.
2. Tag `main` with that version and push the tag:
   ```sh
   v=v$(node -p "require('./package.json').version") && git tag "$v" && git push origin "$v"
   ```
3. The **Release** workflow checks that the tag is on `main` and matches `package.json`, runs the checks, builds the plugin, and publishes a GitHub Release with `drawer_insert.py` attached and that version's `CHANGELOG.md` section as its notes.

CI also builds `drawer_insert.py` on every PR and push and uploads it as a workflow artifact.

## License

[MIT](LICENSE)
