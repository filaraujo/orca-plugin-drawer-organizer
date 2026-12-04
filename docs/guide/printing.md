# Printing tips

## Slicing

- Load all the tile STLs into OrcaSlicer's Prepare tab at once. Each tile is already the right way up, flat on its floor. A tile the plugin turned 90° to fit is exported turned, so drop it on the plate as it comes.
- Print each tile on its own plate if they don't fit together. Each one fits the bed and margin set in the design.
- No supports are needed: the tray is open at the top, finger notches are open at the top, and scoops and top edges are built in small steps.
- A 0.2 mm layer height matches the 1.2 mm floor (six layers) and most scoop steps. The top edge uses at least 4 steps, so a small one has steps thinner than a layer.
- PLA and PETG both work. PETG takes knocks better in a drawer that gets slammed.

## Walls and perimeters

The walls and dividers are 1.6 mm thick by default. With a 0.4 mm nozzle, check in the slicer's preview that each wall is printed as solid perimeters with no gap fill wandering through the middle. If it isn't, change the **Wall** setting to a multiple of your line width, or adjust the line width.

## Fit

- Print one tile first, the one at a corner of the drawer, and try it. If it's tight, raise **Clearance X** and **Clearance Y** by 0.5 mm. If it rattles, lower them.
- Tiles at a divider seam stand next to each other, wall to wall, with the **Gap between tiles** (0.2 mm) between them. They don't need glue or connectors: the drawer holds them in place. At a floor cut the floors just meet, with no wall.
- Use the **Assembly map** from the export to see which tile goes where. Tiles are named by row and column, from the front left.

## Elephant's foot

A first layer that spreads out makes tiles bind on each other at seams. Turn on Orca's elephant foot compensation, or raise the gap between tiles a little.
