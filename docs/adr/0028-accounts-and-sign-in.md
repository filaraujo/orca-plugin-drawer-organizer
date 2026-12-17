# Accounts and sign-in on the Worker

Status: accepted, records the code at 0.38.0. Issues: #320, #321.

## Context

Signed-in users will sync their designs between machines (#320). Sign-in is SSO only, with Google, GitHub and Microsoft, and must work in OrcaSlicer's tab, an embedded browser where Google refuses to sign in. The app is one static page on a Cloudflare Worker; the plugin's Python is kept to local storage (0013).

## Decision

- **Our own OAuth on the Worker** (`src/worker`). A Worker script answers `/auth/*`, `/api/*`, `/link` and `/privacy` (`run_worker_first` in `wrangler.jsonc`) and hands every other path to the app's assets. OAuth is [arctic](https://arcticjs.dev/) (authorization URLs, PKCE, code exchange); there is no hosted auth service. `build:web` bundles the Worker to `dist/worker/index.js`, which `wrangler.jsonc` deploys.
- **D1 holds accounts** (`migrations/`, applied by `deploy.yml` before each deploy). `users`, `identities` (one row per provider account), `sessions`, `handoffs` and `link_attempts`. Tests run the same migrations on `node:sqlite` behind D1's API (`test/worker/d1.ts`).
- **Linked by verified email.** A new provider identity joins the user that already has an identity with the same email, lowercased, only when both emails are verified: Google's `email_verified`, GitHub's verified emails (primary first), Microsoft's personal-account tenant or `xms_edov`. Otherwise it starts a new user. An account with no email can't sign in.
- **Sessions.** A random token in an `HttpOnly`, `SameSite=Lax` cookie (`__Host-session` over https, `session` on a local http server); D1 keeps only its SHA-256. A session lasts 90 days from its last use: `/api/me` renews it, at most once a day so reads don't each write. Sign-out deletes the row. Every `POST` must carry the site's own `Origin`.
- **Orca handoff, with a code.** The tab `POST`s `/auth/handoff` and gets an id, a secret and a six-letter code, unique among open handoffs (a unique index; expired rows are deleted before each new one). The tab shows the code and `<its own origin's host>/link`, and polls `/auth/handoff/poll` with the id and secret. The person opens `/link` in any browser and types the code, in any case, spaces ignored; **Copy link** puts `/link?code=<code>` on the clipboard so pasting skips the typing. A code that is open and not yet signed in to leads to the providers that are on, each carrying the handoff id to `/auth/<provider>/start?handoff=<id>`; any other code gets the same plain error. After the provider, the browser shows the account and the code and asks to confirm; only that browser can (a confirm cookie), so a link sent by someone else can't sign the sender in as you. The next poll gets the session cookie, once, and the handoff is deleted. Handoffs last 10 minutes. The browser itself is not signed in.
- **Wrong codes are limited per IP.** 10 wrong codes in a fixed 10-minute window (`LINK_TRIES`, `LINK_WINDOW_MS`), counted in D1's `link_attempts` by `CF-Connecting-IP`; past that, `/link` answers 429 for the rest of the window, right code or not. With 31⁶ codes, 10 minutes each, guessing someone's open code is out of reach. No paid rate-limit service.
- **Why a code, not the system browser.** Orca's tab loads links and `window.open` inside itself (the #321 spike on macOS), and Orca has no API to open a URL outside. Python's `webbrowser.open` from the plugin does reach the system browser, but on macOS Orca then asks the user to allow running `['/bin/sh', '-c', 'osascript']` and the Python audit event "open": two alarming prompts for a sign-in. The code flow needs no plugin permission, and the bridge stays reading and writing designs and settings (0013).
- **Secrets are Worker bindings.** `GOOGLE_CLIENT_ID`/`_SECRET`, `GITHUB_CLIENT_ID`/`_SECRET`, `MICROSOFT_CLIENT_ID`/`_SECRET`. A provider without both is off, and `/auth/providers` lists the ones that are on. Redirect URIs are `<origin>/auth/<provider>/callback`.
- **Client API** (`src/app/account.ts`): `me`, `providers`, `signInUrl` (a browser navigates there and comes back), `startHandoff` (Orca: the code, the `/link` page to name and the prefilled URL to copy) and `signOut`. On the web, outside Orca, sign-in navigates to the provider and opens no handoff.

## Consequences

- The deploy needs the D1 database's id in `wrangler.jsonc` and a Cloudflare token allowed to edit D1.
- `/privacy` states what is stored and where; a new stored field changes that page.
- A deleted or never-verified email never merges two accounts; merging them by hand is out of scope, as is account deletion.

## One address

The plugin loads the app from `https://drawers.exactfit.design/`, not `drawer-organizer.exact-fit.workers.dev`. A redirect URI is the request's origin, and the OAuth apps accept only `drawers.exactfit.design`, so sign-in has to run on that host. The workers.dev address still serves the app, but sign-in fails there. Its browser designs stay on it, because `localStorage` belongs to one origin, so it isn't redirected.
