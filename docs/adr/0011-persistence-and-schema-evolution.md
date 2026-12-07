# Persistence and schema evolution

Status: accepted, records the code at 0.7.2. Rules: [inventory §11](../business-logic-inventory.md#11-persistence-and-schema) (P1–P5).

## Context

Design files live on users' disks and in OrcaSlicer's plugin storage for years. New settings keep arriving, and old files must open unchanged.

## Decision

- A design is serialised as 2-space JSON plus a newline; the same design gives the same text (P1, `src/core/persist.ts`).
- Loading never validates geometry, so an invalid design still opens and shows its problems (P2).
- `schemaVersion` is checked: missing is 0, newer than the app is refused with "update the plugin", and migrations run one version at a time (P3). None exist yet.
- Fields added within v1 are filled on load with values that keep old files as they were, which differ from `DEFAULTS` on purpose: `dividerDrop` 0 (full height), junction none, scoop 0, flat top, default notch, `defaultDividerHeight` null (P4).
- Stored defaults load field by field, each invalid one falling back (P5).

## Consequences

- Additive fields don't bump the version, so v1 covers several shapes of file. A rename or removal would need a v2 and a migration.
- Open: when a change must bump `schemaVersion` ([open question 7](../business-logic-inventory.md#open-questions)).
