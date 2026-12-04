# How it works

## From a plan to STLs

1. **The design.** You edit a design: the drawer size, the settings, and a layout of compartments. The layout is a tree of splits: a compartment split into columns, one of those split into rows, and so on. Every change is saved as a JSON file in the plugin's storage folder.
2. **The insert.** The drawer size minus the clearance gives the insert's outer size. The walls go inside that, and the dividers go between the compartments, each as thick as a wall.
3. **The tiles.** The insert is cut into tiles that fit the usable bed (the bed minus its margin on every side). See [Where the tiles are cut](#where-the-tiles-are-cut).
4. **The geometry.** The tray is built as a solid with [manifold](https://github.com/elalish/manifold), a geometry library compiled to WebAssembly that runs inside the plugin's tab: walls, dividers, junctions, notches and scoop. Then it's cut into the tiles, and each tile gets its top edge finish.
5. **The export.** Each tile becomes a binary STL. The STLs, the assembly map and the design file download together as one zip.

Everything runs on your computer, inside OrcaSlicer. Nothing is uploaded.

![The tiles of a 420 × 300 mm drawer on a 256 mm bed, pulled apart](img/tiles-exploded.png)

## Where the tiles are cut

Cuts run straight across the whole piece being cut, like a guillotine. A cut goes in one of two places:

- **Along a divider.** The divider becomes two full walls, one on each tile, each a whole wall thick, with the tile gap between them. Once in the drawer they stand back to back. Because that takes more room than one divider, the compartments on either side lose (wall + gap) / 2 each: 0.9 mm with the defaults. The plan's legend calls this **Shrunk size**. This is the clean way to cut, and the plugin prefers it.
- **Through a floor.** When a compartment is itself bigger than the bed, no divider can help, so the cut runs through its floor. Like every cut, it runs straight across the whole piece being cut, so it can pass through other compartments' floors too. Those tile edges have no wall: the floor halves just meet. The plan shows these *forced seams* as dashed lines, and the problem's **Fix** adds a divider there to turn it into a divider seam.

Among all the ways to cut, the plugin picks, in order:

1. honouring every divider you set to **Split**,
2. leaving nothing too big for the bed,
3. the fewest floor cuts,
4. the fewest tiles,
5. the shortest floor cuts,
6. no slivers: the smallest tile as big as possible.

A divider set to **Joined** is never cut.

![The same drawer from above: tiles in their colours, seams as white gaps](img/tiles-plan.svg)

## What the plugin is made of

The plugin is one small Python file, `drawer-organizer_win_x86_64.py`. It adds the **Drawer Organizer** tab, which loads the app (a web page with the editor and the geometry engine) from <https://drawer-organizer.exact-fit.workers.dev/>, the same page you can open in a browser. So the app is always the latest, and it needs an internet connection. The Python side keeps your designs and settings on disk, in the plugin's storage folder; exports are downloads from the page.
