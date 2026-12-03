# FAQ and troubleshooting

## Installing

**Drawer Organizer disappeared after I signed out.**
Hub plugins load only while you're signed in to Orca Cloud. Sign in again.

**Drawer Organizer isn't in File → Plugins.**
Check that you're signed in to OrcaSlicer with the Orca Cloud account that subscribed, and press **Refresh**. For now, hub plugins only install on a current OrcaSlicer Nightly build.

**The tab doesn't appear.**
Tick **Activate** for Drawer Organizer in **File → Plugins**.

**Orca says "duplicate plugin key".**
An older copy installed by hand is still there next to the hub copy. Export its designs first (see [Install](install.md#install-from-the-plugin-hub)), then delete it in **File → Plugins** and restart.

**The tab says it couldn't reach the app.**
The plugin loads the app from <https://drawer-organizer.exact-fit.workers.dev/>, so it needs an internet connection. Check it and press **Try again**.

**The app says to update the plugin.**
The installed plugin is older than the app. Update it in **File → Plugins**, then restart OrcaSlicer.

## Exporting

**Where did my export go?**
It downloads as one zip named after the design, into your Downloads folder. Unzip it to get the STLs.

## Problems in a design

Problems show in the tiles bar, after the tiles: the tile, compartment or divider with the problem gets its own item. Click it to read the problem. When the plugin knows a fix, the problem has a **Fix** button that applies it (and Ctrl+Z takes it back).

**"Wider than the bed: … > … mm"** (or **"Deeper than the bed"**, **"Larger than the bed"**), on a tile
The tile is too big for the usable bed (the bed minus its margin on every side), and no cut can split it: no divider runs across it, the ones that do are set to **Joined**, or a floor cut would land on a divider. If dividers set to **Joined** cross it, **Fix** sets them back to **Auto**. Otherwise add a divider across it, or use a bigger bed or a smaller margin.

**"Wider than the bed: floor cut at … mm"** (or **"Deeper than the bed: floor cut at …"**), on a compartment
The compartment can't fit on the bed whole, so the tile cut runs through its floor (the dashed line on the plan). That edge of each tile has no wall: the floor halves just meet. **Fix** adds a divider at the cut, which turns it into a normal divider seam.

**"Can't carry a seam: it doesn't cross a whole tile"**, on a divider
The divider is set to **Split**, but a cut must run across the whole piece being cut, and this divider stops at another divider. **Fix** sets it back to **Auto**. To cut there anyway, set the divider it ends at to **Split** as well.

**A box in the Design tab shows a problem.** (Or the tiles bar shows the setting instead of tiles.)
The value doesn't work with the rest of the design: for example a top edge bigger than half the wall, a scoop that reaches the top of a divider, or a margin that leaves no bed. The line under the box says which.

## Fit

**The insert is too tight.**
Raise **Clearance X** and **Clearance Y**. Measure the drawer at its narrowest point, and check for rails, screws or a lip.

**The tiles bind against each other at a seam.**
Raise **Gap between tiles**, or turn on elephant foot compensation in Orca.

**There's a gap at the top I didn't expect.**
That's **Clearance top**, 2 mm by default, so the insert clears the drawer above.

## Designs

**Where are my designs kept?**
In the plugin's storage folder, which Orca keeps for it inside its data folder: a `designs` folder with one JSON file per design. They're kept when you update the plugin.

**How do I share a design?**
Turn on **Design file** when exporting, and send the JSON. The other person opens it with **Open design file…** on Home.

**Can I undo?**
Ctrl+Z and Ctrl+Y, in the editor.
