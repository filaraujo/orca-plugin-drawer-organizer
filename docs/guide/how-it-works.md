# How it works

## From a plan to STLs

The drawer minus clearance gives the insert. Walls and dividers are built as one solid with [manifold](https://github.com/elalish/manifold), cut into tiles that fit the bed, and exported as STLs in one zip. It all runs on your computer; nothing is uploaded.

![The tiles of a 420 × 300 mm drawer on a 256 mm bed, pulled apart; each compartment keeps its colour on both tiles it spans](img/tiles-exploded.png)

## Where the tiles are cut

Cuts run straight across, in one of two places:

- **Along a divider** (preferred): it becomes two walls, back to back. Neighbouring compartments lose about 0.9 mm (**Shrunk size** in the legend).
- **Through a floor**, when a compartment is bigger than the bed. That edge has no wall. The plan shows a dashed **Floor seam**; **Fix** adds a divider there.

The plugin honours **Split** dividers first, then picks the fewest floor cuts, then the fewest tiles, avoiding slivers. **Joined** dividers are never cut. A cut follows a divider with a moved segment only if that segment stands at least a wall plus the tile gap off the line; there the cut runs through the floor.

![The same drawer from above: one colour per printed piece, compartments split by a seam in different colours, seams as white gaps](img/tiles-plan.svg)

Colour follows the printed piece. Compartments joined by a shared wall print together and share one colour; compartments a tile seam splits apart (two walls back to back) get different colours. A compartment keeps its colour on every tile it spans. In 3D the walls facing into a compartment take its colour too; wall tops and outside faces stay neutral. A compartment cut by a floor seam shows one colour on both sides of the gap. A moved wall segment never parts colours: the two compartments it stands between share that wall, so they share a colour and a card. A card's size is its piece's outline, a range where that outline steps. Tiles have their own colours only in the **Assembly map**. Elsewhere you see tiles by their names (A.1, A.2…: the piece's letter, then the tile's number) and the gaps between them.

## What the plugin is made of

A small Python file (`drawer-organizer_any.py`) adds the tab and stores your designs. The app itself loads from <https://drawer-organizer.exact-fit.workers.dev/>, so it's always current and needs internet.
