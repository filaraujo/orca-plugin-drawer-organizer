# Design model, defaults and validation

Status: accepted, records the code at 0.7.2. Rules: [inventory §1](../business-logic-inventory.md#1-design-model-defaults-and-validation) (D1–D12), H1, G7, [X7, X8, X14](../business-logic-inventory.md#cross-cutting-inconsistencies).

## Context

A **design** is everything needed to rebuild an **insert**: drawer and **bed** sizes, clearances, wall and floor, finishes and the **layout** (D1, `src/core/design.ts`). Users want sensible starting values, their own preferred values, and clear feedback when a value can't be built.

## Decision

- One schema v1 JSON object holds a design. Built-in `DEFAULTS` (D2) are overridden by the user's stored defaults (`UserDefaults`: every setting except drawer, name and layout) when a new design starts, as one compartment `c1` (D3). *Keep as defaults* copies a design's settings back, bed included (D4).
- The **insert** is the drawer minus clearance on each side and at the top (D5); the inner region is the insert inset by one wall (D6). Both are computed in `src/core/design.ts`, though Home recomputes the insert size for its estimate (X4).
- The core (`validateDesign` in `src/core/design.ts`) is the only judge of whether a design can be built. It reports every **problem** at once, but checks the layout and dividers only once the settings are clean (D7–D11).
- Two values are clamped rather than rejected: a divider height above the rim (H1) and the junction size (G7, 0.45 × the compartment's shorter side). Everything else out of range is a problem.
- Some limits live only in the UI and the core does not hold them: the 5 mm minimum part and the new-design minimums (40 / 10 / 50 mm) (X7). A loaded file, a drag or a typed value can go below them and still generate. The one exception is a moved wall segment (#148): the core refuses one that leaves under 5 mm in a compartment beside it or of a wall its jog trims, because nothing else checks that geometry (`src/core/segments.ts`). The same 5 mm holds along the divider (#156): a segment shorter than that is locked, since moving it (or a neighbour away from it) opens a slot as wide as it is long, and any compartment the moves pinch under 5 mm is refused. Old files carry no moved segments, so they are unaffected.
- Problem strings start with the setting's JSON path, usually followed by its value (`wall 3 mm …`, `divider d2 …`; some carry no value, e.g. `drawer.w must be a number`, `layout: duplicate id …`); the UI parses them back to place each one on its field or strip item (D12, X14).

## Consequences

- A layout problem can hide behind a setting problem until that one is fixed (D11, [open question 10](../business-logic-inventory.md#open-questions)).
- Clamps are silent: no warning says a divider or junction came out smaller than typed (X8).
- The problem text format is an interface between core and UI; changing it breaks field placement (`src/app/designsections.ts`, `src/app/tilebar.ts`).
- Core warnings carry no text, only a kind and ids (X14). Their long `message` strings, read by nothing, were removed rather than written into the export (#131); the strip owns all warning wording (`src/app/tilebar.ts`).
- Open: whether the core should own the UI-only limits and turn clamps into warnings ([open question 3](../business-logic-inventory.md#open-questions)).
