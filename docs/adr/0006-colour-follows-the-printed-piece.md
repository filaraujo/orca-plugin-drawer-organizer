# Colour follows the printed piece

Status: accepted, records the code at 0.7.2. Rules: [inventory §6](../business-logic-inventory.md#6-colour-rules) (C1–C11). Issues: #117, #118, #123.

## Context

Colour tells the user what prints together. Colouring by tile (before #117) or by single compartment showed things that are not printed as one, and colours that jumped on every edit were disorienting.

## Decision

- Colour follows the **printed piece** (#123): compartments on one tile that share a wall are joined into one colour group; a **tile seam** along a divider parts them; a forced **floor seam** never does (C3, `src/app/cellcolors.ts`).
- A notched compartment joins and colours by its floor parts, so it shares a colour with its neighbour across a moved segment, the wall they share ([ADR 0016](0016-wall-segments.md), #152).
- A group starts at the palette slot of its lowest id's number and moves to the next slot no already-coloured neighbour holds, lower ids first, so colours stay put through splits and merges (C4). Neighbouring groups never share a colour (C5).
- Compartment palette: 10 tint/solid pairs, no greys, none shared with the tile palette; past it, hues 137.5° apart (C1, C2).
- One entry point, `pieceColoredCells`, colours the plan, 3D view, strip, Home thumbnails, export mini plan and guide pictures (C6).
- Tile colours (8, cycling) appear only in the **assembly map** and as a dot by a tile id in the Selection tab (C7).
- 3D: floors take their compartment's colour, side faces the colour of the compartment they look into, greyed; tops are ink (C8). A wall face above a lower divider is cut at the divider line (C9, #118). Selection tints teal (C10); a strip card with a problem is orange/red (C11).

## Consequences

- When a design doesn't generate there are no tiles, so each compartment is its own group (C3).
- Grouping and the strip use a 0.01 mm tolerance and their own copies of `overlaps` and id-number parsing, while the core uses 1e-6 mm (X9, X10). Changing one without the other can split a piece's colour from its card.
- Colours depend on stable layout ids ([ADR 0002](0002-compartment-layout-tree.md)).
- With more than 8 tiles, assembly-map colours repeat, possibly on neighbours ([open question 11](../business-logic-inventory.md#open-questions)).
