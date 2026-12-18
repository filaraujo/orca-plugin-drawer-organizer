# React for the UI

Status: proposed. Issues: #397.

## Context

`src/app` is about 10k lines of hand-built DOM made with `h()` from `dom.ts`. Every screen keeps its own state and redraws itself when told to: the Editor (`editor.ts`, about 1.5k lines) has `renderPlan`, `renderInspector`, `renderBar`, `renderTiles` and `renderExport`, and each edit has to call the right ones (`refresh()`, `rerender()`) in the right order. Adding a feature means finding every renderer it touches, and a missed call leaves part of the screen stale. Most of this code is written by agents, from locked artboards.

## Decision

- **React** draws `src/app`. `src/core`, the bridge (`bridge.ts`, `src/web/orca.ts`), the Worker and the shim don't change: the generator stays pure and framework-free.
- **Why React** and not a lighter or more reactive option: agents write React more reliably than anything else, and design-to-code tools and component libraries produce React. Those gains decide it, because agents write most of the UI here. The ~45 KB is about 2% of the 1.9 MB page, which already inlines manifold's WASM and three.js.
- **React Compiler and `eslint-plugin-react-hooks`** from the start. The compiler handles memoising, so components don't need `memo`/`useCallback`. The repo has no linter yet, so ESLint comes in for this one rule set, run in CI. It catches the stale closures and missing effect dependencies that generated hooks code gets wrong most often.
- **Design state is immutable.** A design is never changed once shown ([ADR 0025](0025-memoised-derivations.md)), so it can be React state as it is, and the `WeakMap` memos keep working. Derivations stay in `src/core` and `plansession.ts`, called from components, not rewritten as hooks.
- **One view at a time.** Each PR mounts one React root into a region of the existing page (`createRoot`) and deletes the `h()` code it replaces. The order is #397's: dialogs and the Editor's forms first, then Home, Settings and the Guide, then the plan and the 3D preview. The two styles live side by side until the last view moves, then `h()` goes.
- **The 3D preview** moves to react-three-fiber, last. Until then `preview.ts` sits behind one component that owns the three.js scene in an effect.
- **Storybook** moves to `@storybook/react-vite`. A view's stories move with it, keeping their titles, state names and `play` steps ([ADR 0029](0029-storybook-for-every-view.md)).
- **Build:** esbuild compiles TSX with no plugin. The compiler needs a Babel pass on `src/app`, added to `scripts/build-web.mjs` and to Storybook's Vite config.

## Considered options

- **Preact (+ `compat`)**: same API at about 4 KB, but no React Compiler, and react-three-fiber is unreliable on it. At 2% of the page, the size gain doesn't outweigh those.
- **Solid**: its fine-grained signals are the closest model to today's code. Agents carry React habits into it (destructuring props breaks reactivity), and its ecosystem is smaller.
- **Vue 3, Svelte 5**: good built-in reactivity, but both need their own compiler and file format, and agents mix their old and new APIs (Options vs Composition API, Svelte 4 vs runes).
- **Lit**: standards-based and small, but reactive only within one component, so state shared across the Editor stays manual. Shadow DOM also gets in the way of the app's global CSS.
- **Signals on the existing `h()` code** (`@preact/signals-core`): the smallest change, and it fixes the `render*` bookkeeping. But it leaves a home-grown view layer that agents and tools know nothing about.

## Consequences

- During the move a screen can be half React, half `h()`. State shared across the boundary goes through the plan session and props passed to the root, never by having both styles read the same DOM.
- New UI is written in React from the moment this is accepted, even inside a screen that hasn't moved yet.
- `docs/architecture.md` describes `src/app` as HTML/TS until the move is done; update it when the first React root merges.
