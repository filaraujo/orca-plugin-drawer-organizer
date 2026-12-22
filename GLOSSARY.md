# Glossary

Terms the code, the guide and the issues use. Keep them consistent. This file only defines them; the rules behind each term, and the decisions that set them, are in [docs/adr/](docs/adr/).

## Language

### Design and insert

**Design**: one drawer organizer as saved: drawer and bed sizes, settings and the **layout**.

**Insert**: the printed organizer as a whole, the drawer minus its clearances; its outer shell is the **tray**.
_Avoid_: organizer (for the geometry), box

**Tray**: the insert's floor and outer walls, a rounded box; the **rim** is the top of its outer walls.

**Bed**: the printer bed the **tiles** must fit. The **usable bed** is the bed minus the bed margin on each side.

### Layout

**Layout**: how the tray's inner region is cut into **pieces** and **compartments**: a tree of **splits**, or once a piece's wall has been dragged, **free pieces**, each a box holding a tree of its own.

**Split**: a layout node dividing one compartment along one axis into two or more parts with **dividers** between them. Not a seam.

**Divider**: an inner wall between two compartments of one piece, placed in **free space** by mm or by ratio.

**Free space**: the length a split shares out between its parts: the compartment's length minus the dividers' own thickness. Divider positions are measured in it.

**Compartment**: a fully enclosed space of the insert, bounded by walls and dividers, always a rectangle. It takes its **piece's** colour.
_Avoid_: cell (code-only name), bin, pocket

**Wall segment**: the part of a divider between two walls that meet it, so it borders one compartment on each side. A selected compartment's **edge** is its wall segment on that side. Not a cut segment of a **seam**.

**Merge**: makes two compartments that share a wall one compartment, the divider between them removed.
_Avoid_: merge for two pieces (that is **Join**)

**Crossing**: where two walls meet a third in line, one from each side of it. One wall runs through; the other is two walls. **Flipping** a crossing swaps which one runs through.

**Notch**: a finger cut-out in a divider, centred on the length its compartments share as built, its depth a fraction of that divider's height. On a stretch of a wall seam it is one notch per compartment along the stretch, through both piece walls, and none of its own for a compartment where a divider from the other side meets the seam inside its length. It is left out where another divider meets that divider inside it (a T). Seen from the side it is a **U**, a **cove** or a **catenary**; its **lip**, where it meets the wall top, is rounded by a radius.

### Pieces, tiles and seams

**Piece**: a closed box of compartments with four walls of its own, printed as one and lettered A, B, C…; one card on the **strip**, in one colour. A piece too big for the bed is parted by an **auto seam** where a divider allows, and cut into **tiles** by a **floor seam** where none does.
_Avoid_: printed piece, part

**Piece wall**: one of a piece's own four walls, whatever stands beside it: the drawer, a **gap**, or another piece's wall, where the pair back to back is a **wall seam**.
_Avoid_: outer wall (the tray's)

**Outer size**, **inner size**: a piece's size over its four **piece walls** as printed, and over its compartments' floors. At a seam the outer size stops at the piece's own wall, half the **seam gap** short of the seam.

**Tile**: one bed-sized cut of a piece, one STL in the export, named by its piece's letter and its number in that piece (`A.1`, `A.2`). Only a **floor seam** makes tiles; a cut along a divider makes two pieces.
_Avoid_: part, section

**Gap**: empty space in the drawer, between pieces or beside the drawer's wall; nothing is printed there. **Fill** makes it a new piece; **Grow** stretches a piece beside it over it.

**Seam**: a cut between two printed bodies of the insert: a **wall seam** or a **floor seam**.
_Avoid_: tile seam, print seam

**Wall seam**: a seam between two pieces: two piece walls back to back. A wall seam always parts two pieces; a shared wall inside one piece is a divider. An **auto seam** is a wall seam the tile plan placed where a piece is too big for the bed; any other is one the user set with **Separate**.

**Stretch**: the part of a wall seam between one pair of pieces, made of one or more wall segments. A seam that parts more than two pieces has one stretch per pair.

**Floor seam**: a seam between two tiles of one piece, a straight cut through its floor with no wall along it.

**Join**: turns a wall seam (or one stretch of it) into a divider, so the two pieces beside it become one piece. The opposite of **Separate**.
_Avoid_: merge (for pieces)

**Separate**: turns a divider that runs right across its piece into a wall seam, parting the piece in two.

**Guillotine cut**: a straight cut right across the part of the insert being cut; tiles come only from such cuts, one after another.

**Seam gap**: the space left at a seam between its two sides, so they print apart; each side loses half of it.
_Avoid_: tile gap (`tileGap`, code-only name), gap alone

### Finishes

**Junction**: the finish (none, chamfer or round) on an inside corner where a divider meets a wall or another divider.

**Scoop**: a cove where the floor meets every wall, divider and junction. The guide calls it Floor fillet › Scoop.
_Avoid_: fillet alone

**Top edge**: a chamfer or round band on edges facing open air: at the rim, at each divider height, and along a notch's edges.

### Editor and output

**Strip**: the row of piece cards under the plan, plus an item per problem.

**Problem**: a reason a design does not generate; it blocks generating, unlike a **warning**.

**Warning**: something wrong with a generated design; it never blocks export. **Fix** on a strip card applies the suggested edit.

**Problem badge**: the badge on a Home design card's thumbnail: a count of the design's warnings, or a red "!" when it does not generate.

**Example**: a ready-made design on Home (cutlery tray, junk drawer…) that opens as a new, unsaved design with its own settings.
_Avoid_: template (code-only name)

**Exploded view**: the 3D view with tiles pulled apart along their seams.

**Assembly map**: the exported top-view picture showing each tile in its tile colour with its id.

**Guide**: the in-app help pages.

**Host**: what stores designs and saves files for the app: the browser, or the OrcaSlicer plugin.

**Bridge**: the request channel between the app and its host.

**Plugin key**: the name OrcaSlicer files the plugin and its storage under; it never changes, so saved designs carry over.

### Accounts

**Sync**: copying a signed-in user's designs between their machines through their account.

**Synced design**: a design with a copy in the account.

**Not synced**: a design on this machine with no copy in the account.

**Conflict copy**: the older of two copies of a design that changed on two machines before syncing, kept as "… (conflict)"; the newer keeps the name.

**Tombstone**: the server's record that a design was deleted, so every machine deletes it too.

**Project**: a named group of synced designs; a design is in one or none. Deleting a project deletes its designs everywhere.

**Device**: one signed-in session, named for where it signed in ("OrcaSlicer on macOS", "Chrome on Windows"). Settings › Devices lists them; signing a device out ends its session, and its synced designs leave it the next time it opens.
