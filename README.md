# Drawer Organizer (OrcaSlicer plugin)

Design cabinet drawer inserts inside OrcaSlicer, split them into tiles that fit your printer bed, and export the tiles as STLs.

![The cutlery tray example, split into four tiles](docs/guide/img/example-cutlery-tray.png)

**Try it in your browser:** <https://drawers.exactfit.design/>. It's the same app, no OrcaSlicer needed. Designs and settings stay in that browser, and an export downloads a zip.

**[Glossary](GLOSSARY.md)**: compartment, tile and seam, as the code and issues use them.

**[User guide](docs/guide/README.md)**: install, your first insert, every setting with pictures, printing tips, how it works, FAQ. The app has it too, in Home's **Guide** tab.

## Requirements

- **OrcaSlicer 2.5.0** or later, the first release that installs Orca Cloud plugins.
- An [Orca Cloud](https://cloud.orcaslicer.com) account, signed in both on the website and in OrcaSlicer.
- An internet connection: the plugin loads the app from <https://drawers.exactfit.design/>.

## Install

Drawer Organizer installs from the Orca Cloud **Plugin Hub**:

1. On [Orca Cloud](https://cloud.orcaslicer.com), open **Plugins → Plugin Hub**, find **Drawer Organizer** and press **Subscribe**. (**File → Plugins → Browse plugins** in OrcaSlicer opens the same hub.)
2. In OrcaSlicer, sign in with the same account, open **File → Plugins**, press **Refresh** if needed, and tick **Activate**.
3. Open the **Drawer Organizer** tab in the top bar.

Updates come through the hub, and saved designs are kept.

The plugin is a small Python shim. Its tab loads the app from the hosted site, which updates on every deploy, so the app is always the latest. Python keeps your designs and settings in the plugin's own storage folder (`<plugin storage>/designs/<id>.json` and `settings.json`), so they survive restarts and updates and need no permission. Exports are a zip download, which lands in your Downloads folder.

If the app can't be reached, the tab says so and offers *Try again*. If the installed plugin is too old for the app, the app says to update the plugin from the hub.

The plugin used to be called Drawer Insert; its key is still `drawer_insert`. Orca installs hub plugins in a separate folder from hand-installed ones, so the hub copy may not find the designs of an older copy you installed by hand. Before you switch, export your designs with **Design file** on. See [Install](docs/guide/install.md).

## Use

1. **Home**: start a new design from the drawer's inner width, depth and height and your printer bed, or from an example (cutlery tray, spice rows, bits and drivers, desk stationery, junk drawer). Saved designs are listed here. Settings holds the defaults for new designs. **Guide** is the user guide, also at `/guide` (and `/help`) and behind the editor's **?** button (F1).
2. **Plan**: slice compartments from the edges, drag dividers, and set divider heights and finger notches. Undo and redo work as usual.
3. **3D**: check the model and its tiles, exploded or assembled.
4. **Tiles**: the design is split automatically to fit the bed. Each divider's **Tile seam** decides whether a cut may run along it: **Auto** (the plugin decides), **Split** (always) or **Joined** (never).
5. **Export**: pick the tiles (and the assembly map or design file), and they download as one zip, each tile its own STL, ready to slice.

The [user guide](docs/guide/README.md) walks through it step by step. Designs autosave.

## Settings

All sizes are in mm. **Settings** on Home holds the defaults for new designs; each design keeps its own copy in its **Design** tab. The guide's [Settings](docs/guide/settings.md) page shows what each one does.

| Setting | Default | What it does |
|---|---|---|
| Drawer W × D × H | — | The drawer's inner size. |
| Clearance X / Y / Top | 1 / 1.5 / 2 | Gap to the drawer on each side (X, Y) and below its top. |
| Printer bed size | 256 × 256 | The printable bed, used to split the insert into tiles. |
| Margin | 5 | Space kept free on every bed edge for brim, skirt and purge. |
| Gap between tiles | 0.2 | Gap between neighbouring tiles at a seam. |
| Wall, Floor | 1.6, 1.2 | Wall and divider thickness; floor thickness. |
| Seam walls | Full | Each tile's wall at a seam: **Full** (a whole wall each) or **Half** (the two back to back are one wall thick). |
| Corner radius | 3 | Radius of the outer corners. |
| Divider height | Full, drop 5 | **Full**: dividers stop *Drop* below the wall top. **Custom**: one height for all, from the tray bottom. |
| Finger notch | W 25, D 50 % | Width, and depth as a share of the divider's height, for dividers with a notch. |
| Junctions | Round, 2 | Where dividers meet walls: None, Chamfer or Round. |
| Floor fillet | None | **Scoop**: a cove of the given radius between the floor and the walls, for easy pick-up. |
| Top edge | Flat | Chamfer or Round the top edges of walls and dividers, and the edges of finger notches. |

## How it's built

One app runs in three modes: on the hosted site, locally from a checkout, and in OrcaSlicer through the plugin.

- **`src/core`**: a pure generator, `generate(design) → { tiles, seams, warnings }`, running on [manifold-3d](https://github.com/elalish/manifold) (WASM). It has no DOM or host dependencies, and it's what the tests cover: `generate()`, design load/save (`loadDesign`, `loadDefaults`), the editor's undo history (`createHistory`), and the app's pure helpers (tile estimate, divider placement, split planning, export file names, example templates, the view's shared camera, its Plan/3D state and exploded tiles, the Design tab's section summaries and field errors).
- **`src/app`**: the UI (HTML/TS): Home (new design, examples from `src/templates`, saved designs, Settings, Guide, and the account in its header: `accountui.ts`, `accountstate.ts`) and the Editor (plan, inspector, tiles, export). Its URLs (`route.ts`) are Home and the guide's pages, `/guide/<page>#<section>`; `/help` goes there too. It runs the core in the browser and asks its host (`bridge.ts`) for saved designs and settings.
- **`src/web`**: the app's entry and its host, in the page. Exports are one zip download (`zip.ts`), *Open design file…* is a file input. Designs and settings live in `localStorage`, unless OrcaSlicer put `window.orca` on the page: then they go to the plugin's Python (`orca.ts`). `hello` checks the plugin's `bridgeVersion` first; on a mismatch the app says to update the plugin and stores nothing through it.
- **`src/worker`**: the Worker in front of the app. It answers the account routes and serves every other path from the app's page: SSO sign-in with Google or GitHub (`/auth/<provider>/start`; Microsoft is in the code but stays off until its secrets are set), the Orca handoff (`/auth/handoff`, and `/link`, where the tab's code is typed; 10 wrong codes per IP per 10 minutes), `/api/me`, sign-out (`/auth/signout`), each account's designs (`/api/designs`) and `/privacy`. Accounts, sessions and synced designs live in Cloudflare D1 (`migrations/`). The app calls it through `src/app/account.ts` and the sync engine, `src/app/sync.ts`. See [ADR 0028](docs/adr/0028-accounts-and-sign-in.md) and [ADR 0029](docs/adr/0029-design-sync.md).
- **`host/drawer_insert.py`**: the plugin, a one-file Python shim. It adds the top-bar **Drawer Organizer** tab (Pages capability) on a small inline page that moves to the app's URL once it answers, and answers only `hello` and the design and settings requests, in the plugin's storage folder. No dialogs, no file writes outside its storage.
- **`scripts/build-web.mjs`**: bundles the app, the WASM and the user guide into one HTML page, `dist/web/index.html` (stamping `package.json`'s version into it). `scripts/guide-pages.mjs` turns `docs/guide` into the guide's HTML: pictures inline, links between pages as app routes, and links to other sites as text that copies the address, so no link leaves the app. That's what the site serves and what `npm run serve` serves locally.
- **`scripts/build.mjs`**: fills the app's URL (`scripts/app-url.mjs`) and the version into the shim and writes `dist/drawer-organizer/drawer-organizer_any.py`. Orca takes a plugin file only when its name ends with an OS/arch target; the shim has no OS-specific code, so its target is `_any`, one file for every OS.

Notes on the Orca platform (v2.5.x, alpha plugin API), from the #71 spike on Windows:
- Page HTML must be an inline string, and an inline page has no `localStorage`. A remote page the tab navigates to keeps `window.orca`, and has working storage, downloads and file inputs. Iframes were unreliable, so the tab navigates.
- Messages are JSON only.
- The tab's icon (`get_icon()`) must be an `.svg` or `.png` file, drawn at 20 px, so the shim writes its SVG into the storage folder (`tab-icon.svg`). Orca draws `#262E30` as `#EFEFF0` in its dark theme.
- Whoever can deploy the Worker controls code that talks to the plugin's Python, so the bridge only reads and writes design and settings JSON in the plugin's storage folder.
- Links and `window.open` load inside the tab, not the system browser (#321, macOS), and Orca has no API to open a URL. Python's `webbrowser.open` does, but Orca then prompts to allow `/bin/sh -c osascript` and the audit event "open", so sign-in from the tab is a code typed at `/link` in any browser instead (ADR 0028).

## Develop

```sh
npm install
npm test            # vitest: the core in Node (a sample of the randomized sweeps, no time budgets)
FUZZ_FULL=1 PERF=1 npm test  # the full suite: every sweep at full size, plus the time budgets (nightly.yml runs it)
npm run typecheck
npm run test:host   # Python shim smoke test (stub orca module; PYTHON=… to pick the interpreter)
npm run build       # → dist/drawer-organizer/drawer-organizer_any.py, the plugin (`-- --app-url <url>` loads the app from elsewhere)
npm run build:web   # → dist/web/index.html, the app (one file; deploy.yml deploys it to Cloudflare Workers from main)
npm run serve       # build:web, then serve it at http://127.0.0.1:8765/: the app run locally, no hosted site needed
npm run test:web    # build:web, then drive it in headless Chrome, with browser storage and with a fake plugin: example → autosave → export (CHROME=… to pick the browser)
npm run preview     # build:web, then open dist/preview.html in a browser with a fake plugin (sample designs, in memory; `-- --no-open` only writes it)
npm run guide-images  # redraw the user guide's pictures in docs/guide/img (CI checks them with -- --check)
npm run icons       # redraw assets/icon.svg, icon-512.png (the hub listing) and favicon.svg from src/app/appmark.ts (needs Chrome)
npm run profile     # generate() ms per template × finish setting (-- --runs N, -- --phases [setting])
npm run storybook   # dev only: the plan scenarios (src/scenarios) and the app's views in each state (src/stories), to check by eye (docs/adr/0019, 0029); never deployed
npm run test:stories # the Splits and Merges stories' play functions, headless in Chromium (docs/adr/0020); once: npx playwright install chromium
```

The profiler's `--phases` table splits each template's time under one setting (`all` unless named, e.g. `-- --phases "scoop 8"`) into the stages of `generate()` (the same breakdown `generate(design, { onPhase })` gives). `profile.test.ts` holds a loose time budget that fails on a large slowdown; it runs only under `PERF=1` (CI runs it in a step of its own).

### Accounts locally

```sh
npm run build:web
npx wrangler d1 migrations apply drawer-organizer --local
npx wrangler dev        # the app and the Worker at http://localhost:8787/
```

Sign-in needs a provider's app and its secrets: put them in `.dev.vars` (`GOOGLE_CLIENT_ID=…`; never committed), with the redirect URI `http://localhost:8787/auth/<provider>/callback` registered at the provider. The Worker reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET`; in production they are set with `npx wrangler secret put <NAME>`. A provider without both is off.

### Run in OrcaSlicer against a local app (Windows)

```sh
npm run serve                                                  # the app at http://127.0.0.1:8765/
npm run install-plugin -- --app-url http://127.0.0.1:8765/     # copies to %APPDATA%\OrcaSlicer\orca_plugins\drawer_insert\
```

Or keep the plugin as it is and start OrcaSlicer with `DRAWER_INSERT_APP_URL=http://127.0.0.1:8765/` set: it overrides the plugin's URL (an http(s) URL only; anything else is ignored). Rebuild with `npm run build:web` and reload the tab to see a change.

Use `install-plugin` **or** an install from the hub or from file, not both: each copy adds its own tab, and two copies with one key make Orca reject the plugin ("duplicate plugin key"). The script removes a dialog-installed `drawer_insert.py` or `drawer-organizer_any.py` for you. Then restart OrcaSlicer. Orca keys a hand-installed plugin's storage by its file name, so `install-plugin` installs it as `drawer_insert.py` and designs stay keyed `drawer_insert`; a copy installed from file as `drawer-organizer_any.py` gets its own storage, and a hub copy is keyed by its hub id. The first time such a copy runs with empty storage, it copies the designs and settings from the old `drawer_insert` storage, once; the old storage is left as it was. Remove the old plugin afterwards so there's one tab.

## Release

`package.json`'s version is the only version (see `AGENTS.md` › Version). It is always plain `X.Y.Z`: there are no prereleases, and each release is the tag `vX.Y.Z` on `main`. Releases ship as the plugin file `drawer-organizer_any.py`, published to the OrcaSlicer plugin hub; the app itself ships on every push to `main` (deploy.yml).

1. Merge the PRs. Their titles say what the next version is: each push to `main` runs the **Release PR** workflow (`release-please.yml`), which keeps one PR, `chore: release X.Y.Z`, open with the bumped `package.json`, lockfile and `CHANGELOG.md` section. From 0.39.1 on, sections are in release-please's format: a compare link and date in the heading, and each entry with its issue, PR and commit links.
2. Merge the release PR. release-please tags `vX.Y.Z` and makes a draft GitHub Release. That tag, made with `GITHUB_TOKEN`, starts no workflow, so the same run calls the **Release** workflow.
3. The **Release** workflow checks that the tag is on `main` and matches `package.json`, runs the checks, builds the plugin, and fills the draft with `drawer-organizer_any.py` and that version's `CHANGELOG.md` section as its notes. A `vX.Y.Z` tag pushed by hand still runs it and makes the draft itself.
4. Publish the draft (on GitHub, or `gh release edit "$v" --draft=false --latest`). That runs the **Publish to the Plugin Hub** workflow (`publish-orcacloud.yml`), which downloads the release's plugin file and uploads it to the plugin hub (Orca Cloud) with the release notes, as plain text, as its changelog, logging `HTTP 201` with the version and its security level.

The hub upload uses [Orca Cloud's GitHub publishing](https://cloud.orcaslicer.com/wiki/#publish-from-github): the workflow proves its identity with a GitHub OIDC token, so there is no secret. Only that workflow gets `id-token: write`, and it installs nothing, so that token never reaches npm. It needs a one-time setup by the plugin's owner:

1. In Orca Cloud, open **Plugins › Shared**, click the plugin, then **Edit plugin › GitHub publishing**. Connect `filaraujo/orca-plugin-drawer-organizer` and copy the **Release workflow URL**.
2. In the repo's **Settings › Secrets and variables › Actions › Variables**, set `ORCACLOUD_PUBLISH_URL` to that URL.

Without the variable the workflow skips the upload with a notice, and the file goes to the hub by hand. The tag must be higher than the hub's current version; re-running a publish that already went through fails without side effects.

Orca Cloud accepts the token only from a `release: published` run; a job started by the tag push gets a 401, so the hub upload can't be part of the Release workflow. The Release workflow's draft, made with `GITHUB_TOKEN`, fires nothing, so publishing it by hand is the one upload. To retry a failed upload, re-run the **Publish to the Plugin Hub** run, or turn the release back into a draft and publish it again. GitHub runs the workflow file from the release's tagged commit, so this only works for tags that contain `publish-orcacloud.yml` (v0.6.3 on).

If a **Publish to the Plugin Hub** run started by `release: published` gets HTTP 401, check that the repo connected under **GitHub publishing** is exactly `filaraujo/orca-plugin-drawer-organizer`; a typo there (`orca-plugin-drawer-organize`) caused the 401s before v0.6.3. A run started by a tag push always gets a 401, whatever the repo name.

The hub listing's icon is `assets/icon-512.png` (512×512 PNG), set by hand in the hub's **Edit plugin**. `npm run icons` writes it, and the site's favicon (`assets/favicon.svg`, which `build:web` copies to `dist/web` with the PNG as `apple-touch-icon.png`), from the one drawing in `src/app/appmark.ts`; Orca's tab icon and the Home header use it too.

The listing's description is `assets/hub/description.md`, pasted by hand into **Edit plugin** too; its pictures load from the site (`build:web` copies them to `/hub/`), so they change when `main` deploys. `npm run hub-images` redraws them: the 3D ones (`hero.png`, `bed.png`) with the guide's renderer, the screens (`home.png`, `editor.png`) from the real app in Playwright's Chromium. Screens differ by a few pixels across machines, so CI doesn't check them; redraw after a UI change they show.

CI also builds the plugin on every PR and push and uploads it as the `drawer-organizer` workflow artifact.

## License

[MIT](LICENSE)
