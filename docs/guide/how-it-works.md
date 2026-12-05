# How it works

## From a plan to STLs

The drawer minus clearance gives the insert. Walls and dividers are built as one solid with [manifold](https://github.com/elalish/manifold), cut into tiles that fit the bed, and exported as STLs in one zip. It all runs on your computer; nothing is uploaded.

![The tiles of a 420 × 300 mm drawer on a 256 mm bed, pulled apart; each compartment keeps its colour on both tiles it spans](img/tiles-exploded.png)

## Where the tiles are cut

Cuts run straight across, in one of two places:

- **Along a divider** (preferred): it becomes two walls, back to back. Neighbouring compartments lose about 0.9 mm (**Shrunk size** in the legend).
- **Through a floor**, when a compartment is bigger than the bed. That edge has no wall. The plan shows a dashed **Floor seam**; **Fix** adds a divider there.

The plugin honours **Split** dividers first, then picks the fewest floor cuts, then the fewest tiles, avoiding slivers. **Joined** dividers are never cut.

![The same drawer from above: each compartment in its own colour across its tiles, seams as white gaps](img/tiles-plan.svg)

Colours mark compartments, not tiles. Each compartment has its own colour, different from its neighbours, and keeps it on every tile it spans. In 3D the walls facing into a compartment take its colour too; wall tops and outside faces stay neutral. A compartment cut by a floor seam shows one colour on both sides of the gap. Tiles have their own colours only where tiles are shown: the **Tiles** tab, the outline of a tile you hover on the plan, and the **Assembly map**. Elsewhere you see tiles by their ids (r1c1…) and the gaps between them.

## What the plugin is made of

A small Python file (`drawer-organizer_any.py`) adds the tab and stores your designs. The app itself loads from <https://drawer-organizer.exact-fit.workers.dev/>, so it's always current and needs internet.
