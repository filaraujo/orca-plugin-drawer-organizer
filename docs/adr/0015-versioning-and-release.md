# Versioning and release

Status: accepted, records the code at 0.7.2. Rules: [inventory §15](../business-logic-inventory.md#15-build-version-and-release) (K1, K5, K6).

## Context

The version shows in two places (the plugin header Orca reads and the app's Settings) and releases go to GitHub and the OrcaSlicer Plugin Hub. Hand-kept copies drift.

## Decision

- `package.json` `version` is the only version; the build stamps it into the plugin header and the app (K1, `scripts/build/plugin.mjs`, `scripts/build/web.mjs`). PRs don't touch it: release-please's release PR bumps it from the merged PR titles and writes `CHANGELOG.md` (#355, see `AGENTS.md`). Before #355 every `feat`/`fix`/`perf` PR bumped it, and each layer of a stacked PR conflicted on the same lines.
- The web build is one self-contained HTML page: bundle, WASM and guide inline (K5).
- Release notes are that version's `CHANGELOG.md` section, and a release needs one (K6, `scripts/release-notes.ts`). Merging the release PR tags `vX.Y.Z` and drafts a GitHub Release; the release-please workflow then calls `.github/workflows/release.yml`, which checks the tag is on main and matches `package.json` and attaches the plugin file (a tag pushed by hand runs it too). It then publishes the draft with a fine-grained PAT, which uploads it to the Plugin Hub.
- **Changelog format.** Sections after 0.39.1 are release-please's own (`## [X.Y.Z](compare-url) (date)`, entries with issue, PR and commit links), not hand-written `## X.Y.Z` / `- PR title`: rewriting them to the old style was a script and a job for looks alone. `scripts/release-notes.ts` reads only release-please's headings, so the hand-written sections up to 0.39.1 can no longer be cut as notes. The links make the Plugin Hub notes longer, so its 4,000-byte cut comes sooner.
- **Plain versions** (`test/build.test.ts`). Releases are `vX.Y.Z` tags with no prereleases: no `-beta`, no `+build`.
- **One file, one fetch** (`test/build.test.ts`). The web build works under any base path and from a local server; the only thing it fetches is the Google Tag Manager script, loaded async, and the app never waits for it.
- **PR titles** (`.github/workflows/pr-title.yml`). The PR title becomes the squash commit on main, so a check holds it to Conventional Commits, with types and scopes kept in step with `AGENTS.md` › Commits & PRs. It runs only when the title can have changed (`opened`, `edited`, `reopened`), not on a push.
- **Plugin Hub upload** (`.github/workflows/publish-orcacloud.yml`). A separate workflow, run by `release: published`, uploads a GitHub Release's plugin file to the OrcaSlicer Plugin Hub (Orca Cloud). The Release workflow does not upload itself: Orca Cloud rejects the OIDC token of a run started by the tag push with a 401 (#94, and again at v0.38.0 when the Release workflow called it with `workflow_call`), so the Release workflow publishes the draft instead, with a fine-grained PAT (`RELEASE_TOKEN`, Contents: write on this repo only): an edit made with `GITHUB_TOKEN` fires no workflow. A GitHub App token would not expire, but a PAT was simpler to set up. The draft itself, made with `GITHUB_TOKEN`, fires nothing, so the upload runs once. Without the token the owner publishes the draft by hand. A 401 on a `release: published` run means the repo connected in Orca Cloud's GitHub publishing is not exactly `filaraujo/orca-plugin-drawer-organizer` (https://cloud.orcaslicer.com/wiki/#publish-from-github).
  - It authenticates with an OIDC token (Orca Cloud trusted publishing), so no secret is involved. `id-token: write` is granted only to that workflow, which installs no packages and runs no npm, so the right never reaches a package script.
  - Release notes come from the release (`gh release view`). They are cut to 4,000 bytes (the limit is bytes, not characters); a UTF-8 character cut in half is dropped.
  - Metadata goes with `curl --form-string`, so a `;type=` or a leading `@` in the notes stays literal.
  - Only status, version and security level are logged from the response: it holds check results meant only for the owner, and the workflow log is public.
- ~~**Node scripts that bundle generator code** (`scripts/guide-images.mjs`, `scripts/profile.mjs`) keep packages external (`packages: "external"`), because manifold-3d finds its WASM file beside itself in `node_modules`.~~ Superseded by [ADR 0032](0032-vite-for-the-app-build.md) (#440): the Node tools run their TypeScript with `tsx`, unbundled, so manifold-3d loads from `node_modules` as it is.

## Consequences

- `test/build.test.ts` checks the version in both outputs.
- A version can't be released without a changelog entry.
