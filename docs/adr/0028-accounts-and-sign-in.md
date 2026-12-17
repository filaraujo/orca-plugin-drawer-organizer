# Accounts and sign-in on the Worker

Status: accepted, records the code at 0.38.0. Issues: #320, #321.

## Context

Signed-in users will sync their designs between machines (#320). Sign-in is SSO only, with Google, GitHub and Microsoft, and must work in OrcaSlicer's tab, an embedded browser where Google refuses to sign in. The app is one static page on a Cloudflare Worker; the plugin's Python is kept to local storage (0013).

## Decision

- **Our own OAuth on the Worker** (`src/worker`). A Worker script answers `/auth/*`, `/api/*` and `/privacy` (`run_worker_first` in `wrangler.jsonc`) and hands every other path to the app's assets. OAuth is [arctic](https://arcticjs.dev/) (authorization URLs, PKCE, code exchange); there is no hosted auth service. `build:web` bundles the Worker to `dist/worker/index.js`, which `wrangler.jsonc` deploys.
- **D1 holds accounts** (`migrations/`, applied by `deploy.yml` before each deploy). `users`, `identities` (one row per provider account), `sessions` and `handoffs`. Tests run the same migrations on `node:sqlite` behind D1's API (`test/worker/d1.ts`).
- **Linked by verified email.** A new provider identity joins the user that already has an identity with the same email, lowercased, only when both emails are verified: Google's `email_verified`, GitHub's verified emails (primary first), Microsoft's personal-account tenant or `xms_edov`. Otherwise it starts a new user. An account with no email can't sign in.
- **Sessions.** A random token in an `HttpOnly`, `SameSite=Lax` cookie (`__Host-session` over https, `session` on a local http server); D1 keeps only its SHA-256. A session lasts 90 days from its last use: `/api/me` renews it, at most once a day so reads don't each write. Sign-out deletes the row. Every `POST` must carry the site's own `Origin`.
- **Orca handoff.** The tab `POST`s `/auth/handoff` and gets an id, a secret and a six-letter code. It opens `/auth/<provider>/start?handoff=<id>` in the system browser and polls `/auth/handoff/poll` with the id and secret. After the provider, the browser shows the account and the code and asks to confirm; only that browser can (a confirm cookie), so a link sent by someone else can't sign the sender in as you. The next poll gets the session cookie, once, and the handoff is deleted. Handoffs last 10 minutes. The system browser itself is not signed in.
- **Secrets are Worker bindings.** `GOOGLE_CLIENT_ID`/`_SECRET`, `GITHUB_CLIENT_ID`/`_SECRET`, `MICROSOFT_CLIENT_ID`/`_SECRET`. A provider without both is off, and `/auth/providers` lists the ones that are on. Redirect URIs are `<origin>/auth/<provider>/callback`.
- **Client API** (`src/app/account.ts`): `me`, `providers`, `signInUrl` (a browser navigates there and comes back), `startHandoff` (Orca) and `signOut`. `openExternal` opens the handoff link through the host's `openUrl`. On Orca (macOS, the #321 spike) `window.open` loads the link inside the tab, so the plugin answers `openUrl` with Python's `webbrowser.open`, only for URLs with the app's own scheme and host. A plugin from before `openUrl` refuses it, and the page falls back to `window.open`; the bridge version stays 1, so those plugins keep working for everything else.

## Consequences

- The deploy needs the D1 database's id in `wrangler.jsonc` and a Cloudflare token allowed to edit D1.
- `/privacy` states what is stored and where; a new stored field changes that page.
- A deleted or never-verified email never merges two accounts; merging them by hand is out of scope, as is account deletion.

## One address

The plugin loads the app from `https://drawers.exactfit.design/`, not `drawer-organizer.exact-fit.workers.dev`. A redirect URI is the request's origin, and the OAuth apps accept only `drawers.exactfit.design`, so sign-in has to run on that host. The workers.dev address still serves the app, but sign-in fails there. Its browser designs stay on it, because `localStorage` belongs to one origin, so it isn't redirected.
