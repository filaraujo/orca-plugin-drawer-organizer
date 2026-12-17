# Persistence and schema evolution

Status: accepted, records the code at 0.7.2. Rules: [inventory §11](../business-logic-inventory.md#11-persistence-and-schema) (P1–P5).

## Context

Design files live on users' disks and in OrcaSlicer's plugin storage for years. New settings keep arriving, and old files must open unchanged.

## Decision

- A design is serialised as 2-space JSON plus a newline; the same design gives the same text (P1, `src/core/persist.ts`).
- Loading never validates geometry, so an invalid design still opens and shows its problems (P2).
- `schemaVersion` is checked: newer than the app is refused with "update the plugin", and migrations run one version at a time (P3). The first is v1 → v2 (#148), an identity: v2 adds moved wall segments, and the bump makes an older plugin refuse a v2 file rather than drop its segments. v2 → v3 (#214) is an identity too: v3 adds free pieces on the root (`free`, `walls`, `gaps`, [ADR 0018](0018-free-rectangle-pieces.md)). There is none from 0, so a file with no `schemaVersion` is refused too ("No migration from schemaVersion 0", `test/persist.test.ts`).
- Fields added within v1 are filled on load with values that keep old files as they were (P4). Three differ from `DEFAULTS` on purpose: `dividerDrop` 0 (full height), junction none, and the default notch (below). The rest (scoop 0, flat top, `defaultDividerHeight` null) equal `DEFAULTS`.
- Stored defaults load field by field, each invalid one falling back (P5).
- **Old notch defaults** (`openDesign` in `src/core/persist.ts`). A file without `defaultNotch` loads as notches were cut before notch defaults: a sharp U, 25 mm wide, half the height deep (`{ width: 25, depthRatio: 0.5 }`, shape `u`, lip 0). Since #300 moved the built-in default (50 mm, 0.2), this differs from `DEFAULTS` too.
- **Seam walls.** A file without `seamWall` loads with `"full"`: seam walls used to be full walls.
- **Default notch lip** (`notchDefaults` in `src/core/persist.ts`). A stored default notch whose lip is not under half its width (as in settings kept before notch shapes, with a narrow notch) loses the lip (0), or every new design made from those defaults would be invalid (`test/persist.test.ts`).
- **Stable storage keys** (`KEYS` in `src/web/host.ts`). The browser keys `drawer-organizer/designs`, `drawer-organizer/design/<id>` and `drawer-organizer/defaults` never change, so a site update keeps saved designs.
- **Plugin settings.** In OrcaSlicer, defaults live in the plugin's `settings.json` under `defaults`; keys the 0.3 plugin wrote there are kept (`test/host/smoke.py`).

## Consequences

- Additive fields don't bump the version, so v1 covers several shapes of file. A rename or removal would need a v2 and a migration.
- Open: when a change must bump `schemaVersion` ([open question 7](../business-logic-inventory.md#open-questions)).
