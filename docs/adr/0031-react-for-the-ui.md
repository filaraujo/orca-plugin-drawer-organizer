# React for the UI

Status: accepted. Amends 0019, 0029. Issue: #397.

## Context

`src/app` is about 10k lines of hand-built DOM made with `h()` from `dom.ts`. Every screen keeps its own state and redraws itself when told to: the Editor (`editor.ts`, about 1.5k lines) has `renderPlan`, `renderInspector`, `renderBar`, `renderTiles` and `renderExport`, and each edit has to call the right ones (`refresh()`, `rerender()`) in the right order. Adding a feature means finding every renderer it touches, and a missed call leaves part of the screen stale. Most of this code is written by agents, from locked artboards.

## Decision

- **React** draws `src/app`. `src/core`, the bridge (`bridge.ts`, `src/web/orca.ts`), the Worker and the shim don't change: the generator stays pure and framework-free.
- **Why React** and not a lighter or more reactive option: agents write React more reliably than anything else, and design-to-code tools and component libraries produce React. Those gains decide it, because agents write most of the UI here. React 19 (`react` + `react-dom` client) adds about 310 KB minified, 78 KB gzipped: about a tenth of the page, which is 750 KB gzipped because it already inlines manifold's WASM and three.js. The hosted site serves it, and the page loads once per session, so that tenth is worth paying.
- **React Compiler and `eslint-plugin-react-hooks`** from the start. The compiler handles memoising, so components don't need `memo`/`useCallback`. The repo has no linter yet, so ESLint comes in for this one rule set, run in CI. It catches the stale closures and missing effect dependencies that generated hooks code gets wrong most often. The same run now has `eslint-plugin-jsx-a11y`'s recommended rules too (#541).
- **State is replaced, never changed in place.** A `Design` is never changed once shown ([ADR 0025](0025-memoised-derivations.md)), so it can be React state as it is, and the `WeakMap` memos keep working. The selection, settings and anything else held in React state follow the same rule: a change makes a new object. Derivations stay in `src/core` and `plansession.ts`, called from components, not rewritten as hooks, and anything called while rendering stays pure (StrictMode renders twice).
- **One editor store.** The Editor's design, selection and session state move into a small store with `subscribe` (`src/app/store.ts`), read in React with `useSyncExternalStore`. `h()` code still to move writes to the store and subscribes to it, instead of calling `render*` and `refresh()`. This is the only bridge between the two styles.
- **One view at a time.** Each PR mounts one React root into a region of the existing page (`createRoot`) and deletes the `h()` code it replaces. The order is #397's: dialogs and the Editor's forms first, then Home, Settings and the Guide, then the plan and the 3D preview. The two styles live side by side until the last view moves, then `h()` goes.
- **The 3D preview** moves to react-three-fiber, last. Until then `preview.ts` sits behind one component that owns the three.js scene in an effect.
- **Storybook** stays on `@storybook/html-vite` during the move, since one Storybook has one framework. A moved view's stories become `.stories.tsx` and mount its component with `createRoot` in their render function, as the app does, keeping their titles, state names and `play` steps ([ADR 0029](0029-storybook-for-every-view.md)). The stories glob widens to `.tsx`. When the last view moves, Storybook switches to `@storybook/react-vite` and the `createRoot` wrappers go.
- **Build:** TSX with the automatic runtime (`"jsx": "react-jsx"` in `tsconfig.json`, which esbuild reads). The React Compiler is a Babel plugin, so it runs in an esbuild `onLoad` plugin over `src/app/**/*.tsx` in `scripts/build/web.mjs`, and through `@vitejs/plugin-react` in Storybook's Vite config.

## Considered options

- **Preact (+ `compat`)**: same API at about 4 KB, but no React Compiler, and react-three-fiber is unreliable on it. Its size saving, about a tenth of the page, doesn't outweigh losing those.
- **Solid**: its fine-grained signals are the closest model to today's code. Agents carry React habits into it (destructuring props breaks reactivity), and its ecosystem is smaller.
- **Vue 3, Svelte 5**: good built-in reactivity, but both need their own compiler and file format, and agents mix their old and new APIs (Options vs Composition API, Svelte 4 vs runes).
- **Lit**: standards-based and small, but reactive only within one component, so state shared across the Editor stays manual. Shadow DOM also gets in the way of the app's global CSS.
- **Signals on the existing `h()` code** (`@preact/signals-core`): the smallest change, and it fixes the `render*` bookkeeping. But it leaves a home-grown view layer that agents and tools know nothing about.

## Consequences

- During the move a screen can be half React, half `h()`. State shared across the boundary goes through the editor store, never by having both styles read the same DOM.
- New UI is written in React from the moment this is accepted, even inside a screen that hasn't moved yet.
- `docs/architecture.md` is updated when the first React root merges, to say `src/app` is moving to React and name the store, and again at cleanup.
