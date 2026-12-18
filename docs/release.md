# Release

`package.json`'s version is the only version (see `AGENTS.md` › Version). It is always plain `X.Y.Z`: there are no prereleases, and each release is the tag `vX.Y.Z` on `main`. Releases ship as the plugin file `drawer-organizer_any.py`, published to the OrcaSlicer plugin hub; the app itself ships on every push to `main` (deploy.yml).

1. Merge the PRs. Their titles say what the next version is: each push to `main` runs the **Release PR** workflow (`release-please.yml`), which keeps one PR, `chore: release X.Y.Z`, open with the bumped `package.json`, lockfile and `CHANGELOG.md` section. From 0.39.1 on, sections are in release-please's format: a compare link and date in the heading, and each entry with its issue, PR and commit links.
2. Merge the release PR. release-please tags `vX.Y.Z` and makes a draft GitHub Release. That tag, made with `GITHUB_TOKEN`, starts no workflow, so the same run calls the **Release** workflow.
3. The **Release** workflow checks that the tag is on `main` and matches `package.json`, runs the checks, builds the plugin, and fills the draft with `drawer-organizer_any.py` and that version's `CHANGELOG.md` section as its notes. A `vX.Y.Z` tag pushed by hand still runs it and makes the draft itself.
4. The **Release** workflow then publishes the draft with the `RELEASE_TOKEN` secret (below). That runs the **Publish to the Plugin Hub** workflow (`publish-orcacloud.yml`), which downloads the release's plugin file and uploads it to the plugin hub (Orca Cloud) with the release notes, as plain text, as its changelog, logging `HTTP 201` with the version and its security level. Without that secret the draft stays a draft: publish it by hand (on GitHub, or `gh release edit "$v" --draft=false --latest`).

The hub upload uses [Orca Cloud's GitHub publishing](https://cloud.orcaslicer.com/wiki/#publish-from-github): the workflow proves its identity with a GitHub OIDC token, so there is no secret. Only that workflow gets `id-token: write`, and it installs nothing, so that token never reaches npm. It needs a one-time setup by the plugin's owner:

1. In Orca Cloud, open **Plugins › Shared**, click the plugin, then **Edit plugin › GitHub publishing**. Connect `filaraujo/orca-plugin-drawer-organizer` and copy the **Release workflow URL**.
2. In the repo's **Settings › Secrets and variables › Actions › Variables**, set `ORCACLOUD_PUBLISH_URL` to that URL.

Without the variable the workflow skips the upload with a notice, and the file goes to the hub by hand.

Publishing the draft needs a token other than `GITHUB_TOKEN`, whose events start no workflow. The **Release** workflow uses a fine-grained personal access token, set up by the owner:

1. Create a fine-grained token (**Settings › Developer settings › Personal access tokens › Fine-grained tokens**) for `filaraujo/orca-plugin-drawer-organizer` only, with the one repository permission **Contents: Read and write**.
2. Store it as the repo's Actions secret `RELEASE_TOKEN` (`gh secret set RELEASE_TOKEN`).

Without `RELEASE_TOKEN` the Release workflow leaves the draft with a notice. The token expires; when it does, the publish step fails with a 401 and the draft goes to the hub by hand until a new token is stored. The tag must be higher than the hub's current version; re-running a publish that already went through fails without side effects.

Orca Cloud accepts the token only from a `release: published` run; a job started by the tag push gets a 401, so the hub upload can't be part of the Release workflow. The draft, made with `GITHUB_TOKEN`, fires nothing; publishing it with `RELEASE_TOKEN` (or by hand) is the one upload. To retry a failed upload, re-run the **Publish to the Plugin Hub** run, or turn the release back into a draft and publish it again. GitHub runs the workflow file from the release's tagged commit, so this only works for tags that contain `publish-orcacloud.yml` (v0.6.3 on).

If a **Publish to the Plugin Hub** run started by `release: published` gets HTTP 401, check that the repo connected under **GitHub publishing** is exactly `filaraujo/orca-plugin-drawer-organizer`; a typo there (`orca-plugin-drawer-organize`) caused the 401s before v0.6.3. A run started by a tag push always gets a 401, whatever the repo name.

The hub listing's icon is `assets/icon-512.png` (512×512 PNG), set by hand in the hub's **Edit plugin**. `npm run icons` writes it, and the site's favicon (`assets/favicon.svg`, which `build:web` copies to `dist/web` with the PNG as `apple-touch-icon.png`), from the one drawing in `src/app/appmark.ts`; Orca's tab icon and the Home header use it too.

The listing's description is `assets/hub/description.md`, pasted by hand into **Edit plugin** too; its pictures load from `main`. `npm run hub-images` redraws them: the 3D ones (`hero.png`, `bed.png`) with the guide's renderer, the screens (`home.png`, `editor.png`) from the real app in Playwright's Chromium. Screens differ by a few pixels across machines, so CI doesn't check them; redraw after a UI change they show.

CI also builds the plugin on every PR and push and uploads it as the `drawer-organizer` workflow artifact.
