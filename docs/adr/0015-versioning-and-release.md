# Versioning and release

Status: accepted, records the code at 0.7.2. Rules: [inventory §15](../business-logic-inventory.md#15-build-version-and-release) (K1, K5, K6).

## Context

The version shows in two places (the plugin header Orca reads and the app's Settings) and releases go to GitHub and the OrcaSlicer Plugin Hub. Hand-kept copies drift.

## Decision

- `package.json` `version` is the only version; the build stamps it into the plugin header and the app (K1, `scripts/build.mjs`, `scripts/build-web.mjs`). `feat`/`fix`/`perf` PRs bump it (see `AGENTS.md`).
- The web build is one self-contained HTML page: bundle, WASM and guide inline (K5).
- Release notes are that version's `CHANGELOG.md` section, and a release needs one (K6, `scripts/release-notes.mjs`). Pushing a `vX.Y.Z` tag on main that matches `package.json` publishes a GitHub Release with the plugin file, then uploads it to the Plugin Hub (`.github/workflows/release.yml`).
- **Plain versions** (`test/build.test.ts`). Releases are `vX.Y.Z` tags with no prereleases: no `-beta`, no `+build`.
- **One file, one fetch** (`test/build.test.ts`). The web build works under any base path and from a local server; the only thing it fetches is the Google Tag Manager script, loaded async, and the app never waits for it.
- **PR titles** (`.github/workflows/pr-title.yml`). The PR title becomes the squash commit on main, so a check holds it to Conventional Commits, with types and scopes kept in step with `AGENTS.md` › Commits & PRs. It runs only when the title can have changed (`opened`, `edited`, `reopened`), not on a push.
- **Plugin Hub upload** (`.github/workflows/publish-orcacloud.yml`). A separate workflow uploads a GitHub Release's plugin file to the OrcaSlicer Plugin Hub (Orca Cloud); the Release workflow calls it after publishing. Its `release: published` trigger is a manual fallback: a release published by hand runs it, while the Release workflow's own release (made with `GITHUB_TOKEN`) does not, so the upload never runs twice. A 401 means the repo connected in Orca Cloud's GitHub publishing is not exactly `filaraujo/orca-plugin-drawer-organizer` (https://cloud.orcaslicer.com/wiki/#publish-from-github).
  - It authenticates with an OIDC token (Orca Cloud trusted publishing), so no secret is involved. `id-token: write` is granted only to that upload (the `hub` job in `release.yml`), which installs no packages and runs no npm, so the right never reaches a package script.
  - Release notes come from the release (`gh release view`), not the event: a `workflow_call` run sees the caller's push event. They are cut to 4,000 bytes (the limit is bytes, not characters); a UTF-8 character cut in half is dropped.
  - Metadata goes with `curl --form-string`, so a `;type=` or a leading `@` in the notes stays literal.
  - Only status, version and security level are logged from the response: it holds check results meant only for the owner, and the workflow log is public.
- **Node scripts that bundle generator code** (`scripts/guide-images.mjs`, `scripts/profile.mjs`) keep packages external (`packages: "external"`), because manifold-3d finds its WASM file beside itself in `node_modules`.

## Consequences

- `test/build.test.ts` checks the version in both outputs.
- A version can't be released without a changelog entry.
