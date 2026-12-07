# Versioning and release

Status: accepted, records the code at 0.7.2. Rules: [inventory §15](../business-logic-inventory.md#15-build-version-and-release) (K1, K5, K6).

## Context

The version shows in two places (the plugin header Orca reads and the app's Settings) and releases go to GitHub and the OrcaSlicer Plugin Hub. Hand-kept copies drift.

## Decision

- `package.json` `version` is the only version; the build stamps it into the plugin header and the app (K1, `scripts/build.mjs`, `scripts/build-web.mjs`). `feat`/`fix`/`perf` PRs bump it (see `AGENTS.md`).
- The web build is one self-contained HTML page: bundle, WASM and guide inline (K5).
- Release notes are that version's `CHANGELOG.md` section, and a release needs one (K6, `scripts/release-notes.mjs`). Pushing a `vX.Y.Z` tag on main that matches `package.json` publishes a GitHub Release with the plugin file, then uploads it to the Plugin Hub (`.github/workflows/release.yml`).

## Consequences

- `test/build.test.ts` checks the version in both outputs.
- A version can't be released without a changelog entry.
