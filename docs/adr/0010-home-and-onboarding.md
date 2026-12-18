# Home and onboarding

Status: accepted, records the code at 0.7.2. Rules: [inventory §10](../business-logic-inventory.md#10-home-new-design-examples-settings) (M1–M7), T16, V9, V10. Owner decision: #130.

## Context

Home is where a design starts: a blank one from drawer and bed sizes, an example, or an opened file, plus the user's default settings.

## Decision

- New design: drawer W, D ≥ 40 mm, H ≥ 10 mm, bed ≥ 50 × 50 with room after the margin; blank fields block Create quietly (M1). These minimums are UI-only ([ADR 0001](0001-design-model-and-validation.md)). The bed follows Settings until typed in; an empty name becomes "New design" (M2). A rough tile estimate is shown (T16).
- Five examples open as new unsaved designs with their own settings, not the user's defaults (M3).
- Settings save field by field; a blank or bad value falls back to the built-in default (M4). Scoop picked after None returns at the last scoop size (M5).
- Duplicate saves "<name> copy" as a new design; opening a file makes a new design (M6). Delete needs a second click (M7).
- Each design card shows a thumbnail ([ADR 0008](0008-plan-and-3d-presentation.md)). Owner decisions (#130): the badge is an orange count of the design's warnings, labelled "N warnings"; a design that fails to generate shows a red "!" badge instead (it wins when both apply) and the red sub line "Couldn't generate tiles" (V10, `src/app/designstatus.ts`).
- **Introduction.** On the site, Home opens with a heading and a sentence on what the app does while there are no saved designs, for new visitors and search engines. It goes once a design is saved, and OrcaSlicer's tab never shows it. The words are in `src/app/pagemeta.json`.
- **Shared settings controls** (`properties` in `src/app/properties.ts`). The design-settings controls are built once and used by both Home › Settings and the editor's Design tab, so both show the same boxes and pickers; each builder returns one property's controls and the screen lays them out.
- **Open never hangs.** When the file picker closes with no file and no `cancel` event (older Safari), the window getting focus back ends the pick (`src/web/install.ts`, [ADR 0013](0013-host-bridge-and-plugin-packaging.md); checked in `scripts/smoke-web.mjs`).

## Consequences

- A loaded file can be smaller than the new-design minimums and still open.
- The last-scoop size (8 mm) and comma-decimal parsing are duplicated between Home, the editor and the inspector (X9).
- Open: whether examples should take the user's bed and finishes ([open question 5](../business-logic-inventory.md#open-questions)).
