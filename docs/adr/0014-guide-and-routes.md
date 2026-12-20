# Guide and routes

Status: accepted, records the code at 0.7.2. Rules: [inventory §14](../business-logic-inventory.md#14-guide-and-routes) (U1–U7).

## Context

Help must work inside OrcaSlicer's tab, where opening a new window reloads the tab and loses the session, and on the web, where guide pages should have their own URLs.

## Decision

- The guide is `docs/guide` Markdown in a fixed order, built into the app at build time: pictures inlined, page links become routes, other sites become copy-the-address text, raw HTML refused (U4, `scripts/build/guide-pages.ts`).
- No link leaves the app: in OrcaSlicer's tab the app handles every guide-link click (U5).
- URLs: `<base>` is Home, `<base>guide[/<page>][#section]` a guide page; `/help…` and trailing slashes redirect; anything else opens Home (U1). An unknown guide page keeps its URL and says so (U2). The URL follows the app only over http(s) (U3).
- Contextual links (F1, "How to measure", Settings sections) must land on sections that exist, checked by tests (U6).
- Guide pictures are drawn from the real generator; CI fails if they drift (U7).
- **Guide pictures** (`npm run guide-images`, `scripts/guide/main.ts`). Renders are PNG from the exported STLs; plans and diagrams are SVG, in `docs/guide/img`. With `--check` it writes nothing and fails if any picture differs; PNGs are compared by their pixels, not their bytes, so a different zlib can't fail the check.
- **Software renderer** (`scripts/guide/render.ts`). Binary STL to flat-shaded PNG, seen from the front left and above, with a z-buffer, crease outlines and supersampling: no GPU, no dependency beyond `node:zlib`. Outlines are silhouette edges and sharp creases (faces meeting past 28°), kept where not hidden; scoops and edge finishes are built in print-layer steps, so creases between two thin faces are drawn as shading only, not as lines.
- **Guide SVGs** (`test/guide.test.ts`). No bare attributes (`<rect data-tile …>`): fine in HTML, but browsers refuse such an SVG as an `<img>` and GitHub shows it broken.
- **Help from the editor** (`leave` in `src/app/editor.ts`). Help leaves for Home's Guide tab, which offers a way back to the design, because the OrcaSlicer tab has no Back button.
- **Guide links** (`GuideLink` in `src/app/components/GuideLink/GuideLink.tsx`). They also listen to `auxclick`, because a middle-button click never fires `click`; the right button is left to open the context menu. Copying an address falls back to selecting an off-screen read-only text box and `document.execCommand("copy")` when `navigator.clipboard` is refused, as in older webviews.

## Consequences

- The guide ships inside the single-page build ([ADR 0015](0015-versioning-and-release.md), K5), so it always matches the app version.
