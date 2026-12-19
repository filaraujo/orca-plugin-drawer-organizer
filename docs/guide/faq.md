# FAQ and troubleshooting

## Installing

**Plugin missing or gone?** Sign in to Orca Cloud in OrcaSlicer, press **Refresh** in **File → Plugins**, and tick **Activate**. Needs OrcaSlicer 2.5.0 or later.

**"Duplicate plugin key"?** Remove the old hand-installed copy (export its designs first) and restart.

**"Couldn't reach …"?** Check your internet and press **Try again**.

**Plugin doesn't match / didn't answer?** Update it from the plugin hub and restart OrcaSlicer.

## Exporting

**Where's my export?** A zip in Downloads.

## Problems in a design

Problems turn a card red in the strip under the plan; click it to read them. **Fix** applies a known fix; Ctrl+Z undoes it.

**"Wider / Deeper / Larger than the bed"** (a tile, shown on each compartment on it): nothing can split it. Add a divider across it, set crossing dividers to **Auto**, or use a bigger bed.

**"… floor cut at … mm"** (compartment): the tile edge there has no wall. **Fix** adds a divider, so the compartment becomes two.

**"Can't carry a seam"** (divider): a **Split** divider must cross a whole tile. **Fix** sets it to **Auto**.

**"Can't move it further"** (a dragged wall or edge): going on would leave a compartment under 5 mm. It stops at the limit.

**A Design tab box shows a problem**: the line under it says what conflicts.

## Fit

**Too tight?** Raise **Clearance X** and **Y**. **Tiles bind?** Raise **Seam gap**. **Gap at the top?** That's **Clearance top**.

## Designs

**Where are they?** In the plugin's storage folder, one JSON per design.

**Share one?** Export with **Design file** on; open it with **Open design file…**.

## Accounts

**Signed in on a computer you no longer use?** Open **Devices** in your avatar's menu (or **Settings › Devices**) and press **Sign out** on it, or **Sign out everywhere else**. The account is cut off from that device at once, but its files only change the next time the app opens or syncs there: synced designs leave it, and designs that never synced, or whose edits it couldn't push, stay on it marked "Not synced". A device that is never opened again keeps its files on disk.

**Keep a design on one machine only?** Turn off **Sync** in its **⋯** menu on Home: the design leaves your other machines and stays on this one, marked "Not synced". An account holds any number of designs; only a design over 256 KB can't sync.

**Group designs by room or job?** Signed in, use the **Projects** column on Home: **New project** makes one, and **Move to project** in a design's **⋯** menu puts a design in it (and turns its Sync on). New designs go into the picked project. Deleting a project deletes its designs on every device.
