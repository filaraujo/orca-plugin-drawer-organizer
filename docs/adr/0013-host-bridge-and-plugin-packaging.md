# Host bridge and plugin packaging

Status: accepted, records the code at 0.7.2. Rules: [inventory §13](../business-logic-inventory.md#13-host-bridge-and-the-orcaslicer-plugin) (B1–B16), [§15](../business-logic-inventory.md#15-build-version-and-release) (K2–K4), [X5, X12, X13](../business-logic-inventory.md#cross-cutting-inconsistencies).

## Context

The same app runs in a browser and inside an OrcaSlicer tab. OrcaSlicer plugins are single Python files; Orca keys a local plugin, and its storage, by file name.

## Decision

- **One app, two hosts.** The app talks to one **host** through `call(type, payload)`, made in the same turn so a file picker keeps the click (B1, `src/app/bridge.ts`). The browser host stores designs and settings in `localStorage` (B2, B3, `src/web/host.ts`) and refuses to open a design file over 1 M characters (B14).
- **Python is kept to storage.** Inside OrcaSlicer only `hello`, list/read/write/delete design and get/set defaults go to Python; export and open-file stay in the page (B4). Python stores one JSON file per design plus `settings.json`, atomically, with id and size caps (B7–B9, B16, `host/drawer_insert.py`).
- **Bridge versioning.** `hello` checks `bridgeVersion` (1); on a mismatch the app asks for a plugin update and stores nothing (B5). A request with no reply fails after 10 s (B6). The page's bridge parses JSON-text replies and drops non-reply, unknown-id and late ones (B15). The plugin never lets the tab die: errors become `{ok:false}` replies (B13).
- **Loading.** The tab starts on an inline page and moves to the app URL only once it answers (B11); the URL can be overridden with an http(s) env var (B12, K3).
- **Plugin key `drawer_insert`.** The file ships as `drawer-organizer_any.py`, but installs keep the key `drawer_insert`, because storage (saved designs) is keyed by it (K2, K4). A one-time, resumable copy brings designs from the old storage into an empty new one, never overwriting and leaving the old storage in place (B10).

## Consequences

- The bridge version and the app-URL regex are kept by hand in both TypeScript and Python (X12).
- The size limit differs: 1 M characters in the browser, 5 MB in Python (X5, [open question 2](../business-logic-inventory.md#open-questions)); browser ids are not validated against Python's id rule (B8, X12).
- Class and env-var names still say "drawer insert" (X13, [open question 13](../business-logic-inventory.md#open-questions)).
