# Plan and 3D presentation

Status: accepted, records the code at 0.7.2. Rules: [inventory §8](../business-logic-inventory.md#8-plan-3d-view-and-thumbnails) (V1–V10). Owner decision: #130.

## Context

One view serves editing (a flat plan) and checking (a 3D model that can be exploded into tiles), and the same drawing shows up in thumbnails, the export mini plan and the assembly map.

## Decision

- Front is at the bottom everywhere (V1).
- Every **tile** is drawn as its own piece, with a white gap on each seam, walled all round except along a floor seam (V2). A seam divider draws no line of its own; plain dividers a dark bar; notches grey; custom heights a bare "H40" (V3). Tile ids show only with more than one tile or a single tile too large (V4).
- The legend lists only the marks drawn, and hovering one highlights it (V5).
- Exploded view spreads tiles apart; neighbours across a cut always part (V6).
- Editing happens only at rest, top-down, in Plan mode; the 3D layer fades in over the first 20° of tilt (V7, V8).
- A Home thumbnail is the generated plan; if the design doesn't generate, it is the layout on one neutral tile with no tile count (V9).

## Consequences

- Today a design that doesn't generate reports `warnings: 0`, so Home shows no badge for the most broken designs (V10, `src/app/thumb.ts`). Owner decision (#130): such a design shows a problem badge on Home, and the badge label changes from "N problems" to "N warnings" ([ADR 0010](0010-home-and-onboarding.md)). Not implemented yet.
