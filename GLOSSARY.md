# Glossary

Terms the code, the guide and the issues use. Keep them consistent.

**Compartment**: a fully enclosed space of the insert, bounded by walls and dividers. One compartment can span several tiles (when a floor seam cuts through it). In the layout tree it is a cell (`c1`, `c2`…). Colour follows the printed piece (#123): compartments joined by a shared wall on one tile share one colour, and compartments a tile seam splits apart get distinct colours, wherever compartments are drawn: plan, 3D view (its floor and the wall faces looking into it; wall tops stay neutral), export mini plan, Home thumbnails, legend and guide pictures (`src/app/cellcolors.ts`). All tiles of a compartment share its colour. A new compartment gets a new colour only when a tile seam parts it from its neighbours (a seam divider, or **Fix** adding a divider on a floor seam); a plain divider on one tile keeps one colour on both sides.

**Printed piece**: compartments joined by shared walls on one tile, printed together; what a strip card shows, in its one colour (#125). Compartments a tile seam splits apart are separate pieces (`printedPieces` in `src/app/tilebar.ts`, grouping from `joinedGroups` in `src/app/cellcolors.ts`).

**Tile**: a piece of geometry cut by a print seam so it fits the bed; one STL in the export (`r1c1`, `r1c2`…). Tiles are not compartments and get no fill colour of their own where compartments are drawn. Per-tile colours appear only in the assembly map, and as a dot by a tile's id in the Selection tab (`src/app/tiles.ts`). The strip under the plan shows printed pieces, never tiles (#117) or single compartments (#125).

**Seam**: where two tiles meet. A **tile seam** runs along a divider, which becomes two walls back to back, so it lies between two compartments. A **floor seam** (forced) cuts through one compartment's floor, so both sides keep that compartment's colour.
