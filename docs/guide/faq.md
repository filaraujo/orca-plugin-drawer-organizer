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

**"Can't move it there"** (wall segment): the move would split a compartment in two or leave part of one under 5 mm. The segment stays where it was.

**A Design tab box shows a problem**: the line under it says what conflicts.

## Fit

**Too tight?** Raise **Clearance X** and **Y**. **Tiles bind?** Raise **Gap between tiles**. **Gap at the top?** That's **Clearance top**.

## Designs

**Where are they?** In the plugin's storage folder, one JSON per design.

**Share one?** Export with **Design file** on; open it with **Open design file…**.
