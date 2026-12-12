# Bottom strip: one card per printed piece

Status: accepted, records the code at 0.7.2. Rules: [inventory §7](../business-logic-inventory.md#7-bottom-strip-printed-piece-cards-and-problems) (S1–S9), [X2](../business-logic-inventory.md#cross-cutting-inconsistencies). Issues: #117, #125.

## Context

The **strip** under the plan lists what the user will print and where each **warning** or **problem** sits. It showed tiles, then compartments; neither matched the objects that come off the printer.

## Decision

- One card per **printed piece** (#125), never per tile (#117) or per compartment (S1, `src/app/tilebar.ts`).
- A piece is lettered A, B, C… (#122) in order of the rank of its front edge among pieces and of its left edge within that row, as laid out, to 0.1 mm (S2); once lettered it keeps its letter ([ADR 0022](0022-piece-letters-kept.md), #230). A card shows W × D after seams, the tray height and a small 3D model (S3). Clicking a card selects all its compartments (S9). The size is the piece's outline, a range where that outline steps (`400 × 146.9–300`, [ADR 0016](0016-wall-segments.md), #152).
- Warnings map to cards with a **Fix**: `oversizeCompartment` on the piece holding the compartment, Fix adds a divider on the first forced line (S4); `tileTooLarge` on each piece on that tile, Fix sets Joined dividers inside it back to Auto (S5); `seamNotPossible` as its own divider item, Fix sets it back to Auto (S6).
- An invalid design shows one item per problem, no cards and no Fix (S7).
- A new warning kind fails the build until the strip handles it (S8, `never` check).

## Consequences

- Tiles are named after their piece: card A's tiles are A.1, A.2… (#122, X2).
- The card height is the rim even when every divider is lower ([open question 8](../business-logic-inventory.md#open-questions)).
- `Piece` names three types in code: the planner rectangle (`src/core/tiles.ts`), an exploded part of a tile (`src/app/pieces.ts`) and the printed piece (`src/app/tilebar.ts`); only the last is a **printed piece** (X3).
- Some comments and a test name still describe cards per compartment or per tile from before #117 and #125 (X11).
- Fix on an oversize compartment fixes one forced line per click ([open question 9](../business-logic-inventory.md#open-questions)).
