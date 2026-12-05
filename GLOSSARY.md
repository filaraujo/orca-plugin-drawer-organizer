# Glossary

Terms the code, the guide and the issues use. Keep them consistent.

**Compartment**: a fully enclosed space of the insert, bounded by walls and dividers. One compartment can span several tiles (when a floor seam cuts through it). In the layout tree it is a cell (`c1`, `c2`…). Each compartment has its own colour, distinct from its neighbours, wherever compartments are drawn: plan, 3D view (its floor and the wall faces looking into it; wall tops stay neutral), export mini plan, Home thumbnails, legend and guide pictures (`src/app/cellcolors.ts`). All tiles of a compartment share its colour; only a new compartment (a split, or **Fix** adding a divider on a floor seam) gets a new one.

**Tile**: a piece of geometry cut by a print seam so it fits the bed; one STL in the export (`r1c1`, `r1c2`…). Tiles are not compartments and get no fill colour of their own where compartments are drawn. Per-tile colours appear only where tiles themselves are shown: the Tiles tab's cards and dots, a hovered tile's outline on the plan, and the assembly map (`src/app/tiles.ts`).

**Seam**: where two tiles meet. A **tile seam** runs along a divider, which becomes two walls back to back, so it lies between two compartments. A **floor seam** (forced) cuts through one compartment's floor, so both sides keep that compartment's colour.
