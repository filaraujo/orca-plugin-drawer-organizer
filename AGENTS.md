# Agents

Layout, scripts and the Orca platform notes are in `README.md`.

## Working

- Make code changes in a git worktree on a new branch, never in the main checkout.
- A UI issue links a locked artboard: build from the artboard, the issue prose is a summary of it.
- Terms (compartment, tile, seam) are defined in `GLOSSARY.md`; use them as defined.
- No code comments; `test/comments.test.ts` fails on any beyond `test/comments-baseline.json`. Put the why in names, tests, or an ADR in `docs/adr/`; tool directives (`@ts-expect-error`, shebangs) are allowed.

## Commits & PRs

Every PR is squash-merged, so **the PR title is the commit on `main`**. Write it as a [Conventional Commit](https://www.conventionalcommits.org/en/v1.0.0/); the `PR title` check fails otherwise.

```
type(scope)!: subject (#issue)
```

- **type**: `feat` `fix` `perf` `refactor` `test` `docs` `build` `ci` `chore` `revert` `style`
- **scope** (optional): `editor` `plan` `3d` `home` `settings` `generator` `export` `host` `profiler` `skills` `ci` `deps`
- **subject**: starts lowercase, no trailing period; whole title ≤ 72 characters
- `!` after the scope (plus a `BREAKING CHANGE:` line in the body) when old design files or an installed plugin stop working
- End with the issue the PR closes, `(#41)`; GitHub adds the PR number on merge

```
feat(editor): selection tab figma panel, filled fields, +/− overrides (#41)
fix(generator): no sliver cuts at top edge inside corners under a big scoop
perf(generator): scoop layers within 0.1 mm share one hollow
```

Branch commits are squashed away, so their messages are free-form; use the same format anyway.

## Version

`package.json` `version` is the only version. The build writes it into the plugin header Orca shows and into the app (Settings, bottom); `test/build.test.ts` checks both.

A `feat`, `fix` or `perf` PR bumps it with `npm version <level> --no-git-tag-version` and adds its title under that version's heading in `CHANGELOG.md` (new heading on top if the bump made one):

| PR type | level, before 1.0 | level, from 1.0 |
|---|---|---|
| `fix`, `perf` | `patch` | `patch` |
| `feat` | `minor` | `minor` |
| `!` (breaking) | `minor` | `major` |

Other types leave the version alone.

## Agent skills

### Issue tracker

GitHub issues on `filaraujo/orca-plugin-drawer-organizer`, through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` (created with the first ADR) at the repo root. See `docs/agents/domain.md`.
