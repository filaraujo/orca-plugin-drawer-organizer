# Analytics: a few usage events, nothing the user typed

Status: accepted, records the code at 0.37.0. Issues: #311.

## Context

The app page loads Google Tag Manager (`src/app/index.html`), and #311 sends it events for designs created and opened, exports and guide pages. Designs, file paths and URLs hold text people type, which must not leave the app.

## Decision

- **Events on the `dataLayer`** (`track` in `src/app/track.ts`). Usage events are pushed onto the page's `dataLayer` for Google Tag Manager, each with the host (`orca` or `web`) and the app version. Where the page has no `dataLayer`, nothing is sent.
- **Only what the app ships or counts.** Events carry counts, sizes rounded to 10 mm (`drawerParams`) and names the app ships (example designs, guide pages, warning kinds): never a design's name or anything else the user typed.
- **Export errors by type** (`src/app/editor.ts`). A failed export sends only the error's type (`name`): its message can carry file paths.
- **Unknown guide pages** (`src/app/home.ts`). A guide page typed in the URL that the guide doesn't have is user text, so it is sent as `"unknown"`.
- **No visit under test** (`scripts/smoke-web.mjs`). The smoke test blocks Google Tag Manager and Google Analytics: a test run is no visit. The `dataLayer` still fills, so the test checks the events.

## Consequences

- A new event or parameter must be a count, a rounded size or a name the app ships; free text from the user stays out.
- Analytics never breaks the app: with no `dataLayer`, `track` does nothing.
