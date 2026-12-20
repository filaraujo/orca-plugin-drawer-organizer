# Storybook for every view and state, dev only

Status: accepted, records the code at 0.38.0. Issues: #340. Amends 0019's "Plan only".

## Context

0019 put only the plan in Storybook. The rest of the UI (Home, dialogs, menus, the inspector, the tiles bar) could only be seen by clicking through the running app into the right state, and some states are hard to reach that way: an account that's full, a conflict copy, offline, Orca's sign-in code. A view can't be refactored a piece at a time if nobody can see each of its states before and after.

## Decision

- **Every view, every state worth checking.** Stories cover the whole UI, not just the plan, one view per PR (#340 keeps the list). Plan stories stay in `stories/plan/`; the rest are in `stories/views/`.
- **The app's own view code.** A story mounts the functions from `src/app/` that the app calls, never a copy of their markup, with fake data and no host, Worker or network. Fakes live next to the stories (`stories/views/account.ts`: a fake sync engine feeding the real `accountState`, a fake sign-in client; `home.ts`: Home over a fake design store).
- **A part is cut from the whole.** A view built inside a screen's closure (Home's New design card, its rows) gets its story by mounting the whole screen and showing that one element, still live, rather than by exporting it first. Storybook defines what the web build bakes in (`__APP_VERSION__`, `__GUIDE__`).
- **Views take what they need.** A view that reaches into app state, the host or `fetch` is refactored, as it gets its story, to take those as arguments (a state object or `deps`), as `accountui.ts` does. Each refactor keeps behaviour the same.
- **Grouped by screen, named by state.** Titles are the screen and the view (`Home/Header`, `Dialogs/Sign in`); story names are the state (`Signed in · offline`, `Orca · code expired`).
- **A state behind a hover or click** (a tooltip, an open menu) is its own story whose `play` does that one step and checks what shows. Every story is tagged `play`, so `npm run test:stories` renders each one in Chromium. Anything a view puts on `document.body` (dialogs, menus, tooltips) is cleared by the story file's `beforeEach`.
- **Still dev only**, as 0019 says: nothing in `build:web`, and CI's `storybook build` fails a PR whose story stops compiling.

## Consequences

- A new view or state comes with its story; a refactor of a view checks its stories by eye.
- A view that can't be mounted without the host or network has to be split before it gets a story.
