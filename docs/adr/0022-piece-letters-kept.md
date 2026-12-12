# Piece letters kept on the design

Status: accepted, records the code at 0.29.2. Issues: #230. Amends S2 of [ADR 0007](0007-bottom-strip.md).

## Context

A printed piece's letter came only from where it sat (#122): the pieces in grid order, lettered A, B, C… Separating a piece (#227), merging two (#226) or pushing a wall far enough to change the order renamed every piece after it, and their tiles with them (C.1 became D.1), though those pieces had not changed.

## Decision

- **Stored per compartment** (`Design.letters`, compartment id → letter, optional): pieces are worked out from the layout and tile plan on every build, so the letter sits on what lasts, the compartments.
- **Resolved on every build** (`pieceNames` in `src/app/tilebar.ts`): in grid order, each piece takes the first letter its compartments hold that no earlier piece took. A merge keeps the first of its letters; a separated piece's front part keeps it. A piece holding none takes the first letter no piece holds, so a letter a merge freed is used again.
- **Written back by the editor** (`lettered` in `src/app/plansession.ts`, from `apply`): every design it shows carries its pieces' letters, so the next edit, made from it, keeps them. The scenarios letter their steps the same way (`edit` in `src/scenarios/scenario.ts`).
- **No migration**: a file without `letters` (older files, templates, new designs) is lettered by grid position, as before, and keeps those letters from its first edit.

## Consequences

- Letters follow the history of edits, not the layout: two designs that look alike can be lettered differently, and letters can skip (A, B, D after a merge).
- Saved files grow a `letters` map; the schema stays at v3, and an older version opening one ignores it.
