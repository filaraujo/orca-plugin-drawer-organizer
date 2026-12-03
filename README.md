# Drawer Organizer (OrcaSlicer plugin)

Design cabinet drawer inserts inside OrcaSlicer, split them into tiles that fit your printer bed, and export the tiles as STLs.

<!-- Once GitHub Pages is live (#64), add: **Try it in your browser:** <https://filaraujo.github.io/orca-plugin-drawer-organizer/>. It's the same app, no OrcaSlicer needed. Designs and settings stay in that browser, and an export downloads the files. -->

The repo was `orca-plugin-drawer-insert`; the plugin still installs as `drawer_insert` and shows a **Drawer Insert** tab, so saved designs stay where they are.

## Requirements

- A current **OrcaSlicer Nightly** build. Plugins on Orca Cloud are in beta, and for now only Nightly builds can install them.
- An [Orca Cloud](https://cloud.orcaslicer.com) account, signed in both on the website and in OrcaSlicer.
- Windows. Folder pickers, the Open dialog and *Show export folder* use Win32. On macOS and Linux the tab loads, but you cannot pick an export folder or open a design file.

## Install

Drawer Organizer installs from the Orca Cloud **Plugin Hub**:

1. On [Orca Cloud](https://cloud.orcaslicer.com), open **Plugins → Plugin Hub**, find **Drawer Organizer** and press **Subscribe**. (**File → Plugins → Browse plugins** in OrcaSlicer opens the same hub.)
2. In OrcaSlicer, sign in with the same account, open **File → Plugins**, press **Refresh** if needed, and tick **Activate**.
3. Open the **Drawer Organizer** tab in the top bar.

Updates come through the hub. The first export to a folder asks for permission to write there; designs and settings live in the plugin's own storage folder and need none.

The plugin used to be called Drawer Insert; its key is still `drawer_insert`. Orca installs hub plugins in a separate folder from hand-installed ones, so the hub copy may not find the designs of an older copy you installed by hand. Before you switch, export your designs with **Design file** on. See [Install](docs/guide/install.md).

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
- **`host/drawer_insert.py`**: the thin Python host. It adds a top-bar **Drawer Insert** tab (Pages capability), shows the folder picker and Open dialog (Win32 via ctypes; Orca's Python has no tkinter), writes exported files, and keeps designs (`<plugin storage>/designs/<id>.json`, autosaved), Settings (the defaults for new designs) and export folders (`settings.json`) in the plugin's storage folder. Every Orca API call lives here.
- **`src/web`**: the GitHub Pages site's browser host. It answers the same requests as the Python host, in the page: designs and settings in `localStorage`, exports as downloads, *Open design file…* as a file input. There are no export folders on the web, so the app hides the folder button and *Show export folder*.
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
npm run test:host   # Python host smoke test (stub orca module; PYTHON=… to pick the interpreter)
npm run build       # → dist/drawer_insert/drawer_insert.py (+ dist/page.html for browser debugging)
npm run build:web   # → dist/web/index.html, the GitHub Pages site (one file; pages.yml deploys it from main once the PAGES_ENABLED repo variable is true)
npm run test:web    # build:web, then drive it in headless Chrome: example → autosave → export (CHROME=… to pick the browser)
npm run preview     # build, then open dist/preview.html in a browser with a fake Orca (sample designs, in memory; `-- --no-open` only writes it)
npm run profile     # generate() ms per template × finish setting (-- --runs N, -- --phases [setting])
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown.

### Install a dev build (Windows)

```sh
npm run install-plugin   # copies to %APPDATA%\OrcaSlicer\orca_plugins\drawer_insert\
```

Use this **or** Orca's *install from file*, not both: two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed copy for you. Then restart OrcaSlicer.

## Release

`package.json`'s version is the only version (see `AGENTS.md` › Version). It is always plain `X.Y.Z`: there are no prereleases, and each release is the tag `vX.Y.Z` on `main`. Releases ship as the single `drawer_insert.py`. Users install it from the Orca Cloud Plugin Hub; the GitHub release keeps the same file for the record.

1. Merge the PRs. Each `feat`, `fix` or `perf` PR has already bumped the version and added its line to `CHANGELOG.md`.
2. Tag `main` with that version and push the tag:
   ```sh
   v=v$(node -p "require('./package.json').version") && git tag "$v" && git push origin "$v"
   ```
3. The **Release** workflow checks that the tag is on `main` and matches `package.json`, runs the checks, builds the plugin, and publishes a GitHub Release with `drawer_insert.py` attached and that version's `CHANGELOG.md` section as its notes.
4. A second job, **Publish to the Orca Cloud Plugin Hub**, then uploads that release's `drawer_insert.py` as `drawer_insert_any.py` (Orca Cloud wants a target OS suffix; `_any` is every OS), with the same notes and `docs/hub-description.md` as the listing's description. It runs only when the repo variable `ORCA_CLOUD_PLUGIN_ID` holds the listing's id (from its Release workflow URL on Orca Cloud) and the listing is connected to this repo (Edit plugin → GitHub publishing). It signs in with GitHub's OIDC token, so there's no secret, and only this job can mint one. If the hub refuses or times out, re-run just that job.

The hub only takes a version higher than the one it has. For the first listing:

1. Upload `drawer_insert_any.py` for 0.4.0 by hand when you create the listing.
2. Tag `v0.4.0` while `ORCA_CLOUD_PLUGIN_ID` is still unset, so that release goes to GitHub only.
3. Then set `ORCA_CLOUD_PLUGIN_ID`. From `v0.5.0` on, every release goes to both.

CI also builds `drawer_insert.py` on every PR and push and uploads it as a workflow artifact.

## License

[MIT](LICENSE)
