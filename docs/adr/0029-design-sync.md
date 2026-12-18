# Design sync

Status: accepted, records the code at 0.40.0. Issues: #320, #322, #323.

## Context

A signed-in user's designs should follow them between machines (#320). Designs live in a **host**: the browser's `localStorage` or the OrcaSlicer plugin's folder, through Python that only touches local files (0013). Accounts and sessions are on the Worker in D1 (0028).

## Decision

- **Sync runs in the web app** (`src/app/sync.ts`), against whichever host is installed, through the same `listDesigns`, `readDesign`, `writeDesign` and `deleteDesign` messages the app sends. The Python bridge is unchanged and the bridge version stays 1.
- **D1 holds each account's designs** (`migrations/0002_designs.sql`, `src/worker/designs.ts`): one row per design with the index fields (name, `rev`, `modified`, deleted) and the JSON. `GET /api/designs` is the index, tombstones included; `GET|PUT|DELETE /api/designs/<id>` the design. Ids are made by the client (a UUID), unrelated to host ids.
- **One limit on the server: 256 KB of UTF-8 JSON per design.** A bigger one gets 413; the client never blocks a save, so the design stays local, **Not synced**. An account holds any number of designs: the cap of 20 live designs (403 `limit`) was dropped in #398, to revisit once the app has more users. Each pass uploads every design with no copy, most recently changed first. A new id that another request created first gets 409, like any stale write.
- **Revisions, not clocks, detect conflicts.** Every write bumps `rev`; a `PUT` names the `rev` it was based on and gets 409 otherwise. A design changed on both sides keeps both: the copy with the later `modified` keeps the name (and the server id); the other becomes a new local design named "… (conflict)" that uploads like any unsynced design.
- **Dirty means `modified` moved.** The engine stores, per local design, its server id, the `rev` and the host's `modified` at the last sync (`localStorage`, per account). A design whose `modified` differs has edits to push; a linked design missing locally was deleted. So saves only need a nudge: `call` in `bridge.ts` tells `onDesignsChanged` listeners after a write or delete, and the engine pushes a second later. The engine's own writes go through `hostCall`, which doesn't.
- **Deletes are tombstones.** `DELETE` clears the JSON and keeps the row, so other machines delete their copy; a tombstoned id refuses writes (410). A design edited here and deleted elsewhere keeps the edits as a new design. There is no restore.
- **When.** A pass pulls (deletes, downloads, conflicts) then pushes. It runs when the app opens with a session, after each save (debounced), and when the browser comes back online.
- **Pulls while open** (#337). A visible app pulls when it regains focus or becomes visible, and every 2 minutes (`src/app/livepull.ts`). This background pass (`poll()`) is skipped while another pass runs or a save waits to push. It sends the `ETag` from the last pass that succeeded without writing to the server; the Worker answers 304 when the account's row count and sum of revisions match, so an unchanged account costs one small request. It never shows `syncing`; on success it repeats `synced`, so "Synced · just now" stays true. Status is `synced`, `syncing`, `offline` (no network or a 5xx) or `signed-out` (no session, or a 401).
- **Sign-out** runs a pass, ends the session, then deletes every design whose last sync matches it. Designs never synced, or with edits that couldn't be pushed, stay, Not synced; the latter keep their link, so the next sign-in to the same account pushes them instead of duplicating. If the server can't be reached, sign-out still happens on the machine, and the next open ends the session before syncing.
- **API for the UI** (#323): `createSync(...)` gives `status`, `count` (designs in the account), `start(id?, "open" | "sign-in")`, `sync()`, `poll()`, `changed()`, `notSynced()`, `isNotSynced(id)`, `isTooLarge(id)`, `signOut()` and `on(listener)` with `status`, `synced`, `conflict`, `not-synced`, `designs-changed`, `replaced` (a pull overwrote this local design) and `uploading` (`done` of `total`) events. An offline open resumes as the account last signed in on that machine.
- **The open design** (#323). `beforePass` runs before each pass pulls; the app saves the Editor's unsaved edits there, so a design edited here and elsewhere takes the conflict path and keeps both copies. On `replaced` for the open design the Editor reloads it (`src/app/followpulls.ts`), so its next save starts from the pulled version.

## Consequences

- Sync state is in the page's `localStorage`, beside the host's data. If it's lost, the next pass downloads the account's designs again and uploads the local ones, which can duplicate designs; nothing is lost.
- An Editor save that lands after a pass's `beforePass` and before that pass overwrites the same design isn't covered: one of the two versions is lost. The window is one pass's network round trips.
- Conflict naming trusts each machine's clock only to pick which copy keeps the name.
- Defaults for new designs are never sent.
