# Guide and routes

Status: accepted, records the code at 0.7.2. Rules: [inventory §14](../business-logic-inventory.md#14-guide-and-routes) (U1–U7).

## Context

Help must work inside OrcaSlicer's tab, where opening a new window reloads the tab and loses the session, and on the web, where guide pages should have their own URLs.

## Decision

- The guide is `docs/guide` Markdown in a fixed order, built into the app at build time: pictures inlined, page links become routes, other sites become copy-the-address text, raw HTML refused (U4, `scripts/guide-pages.mjs`).
- No link leaves the app: in OrcaSlicer's tab the app handles every guide-link click (U5).
- URLs: `<base>` is Home, `<base>guide[/<page>][#section]` a guide page; `/help…` and trailing slashes redirect; anything else opens Home (U1). An unknown guide page keeps its URL and says so (U2). The URL follows the app only over http(s) (U3).
- Contextual links (F1, "How to measure", Settings sections) must land on sections that exist, checked by tests (U6).
- Guide pictures are drawn from the real generator; CI fails if they drift (U7).

## Consequences

- The guide ships inside the single-page build ([ADR 0015](0015-versioning-and-release.md), K5), so it always matches the app version.
