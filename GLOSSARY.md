# Glossary

Terms the code, the guide and the issues use. Keep them consistent. Rules behind each term, and where they live in code, are in [docs/business-logic-inventory.md](docs/business-logic-inventory.md); the decisions behind them are in [docs/adr/](docs/adr/).

## Language

### Design and insert

**Design**: one drawer organizer as saved: drawer and bed sizes, settings and the **layout**, in schema v3 JSON (`src/core/design.ts`).

**Insert**: the printed organizer as a whole, the drawer minus its clearances; its outer shell is the **tray**.
_Avoid_: organizer (for the geometry), box

**Tray**: the insert's floor and outer walls, a rounded box; the **rim** is the top of its outer walls.

**Bed**: the printer bed the **tiles** must fit. The **usable bed** is the bed minus the bed margin on each side.

### Layout

**Layout**: the tree of **splits** that cuts the tray's inner region into **compartments** (`src/core/layout.ts`); or, once a piece's wall has been dragged, **free pieces**: boxes on the root, each holding a tree of its own (#214, `src/core/free.ts`).

**Split**: a layout node dividing one compartment along one axis into two or more parts with **dividers** between them. Not the **seam mode** of the same name.

**Divider**: an inner wall between two compartments (`d1`, `d2`…), placed in **free space** by mm or by ratio.

**Free space**: the length a split shares out between its parts: the compartment's length minus the dividers' own thickness. Divider positions are measured in it.

**Compartment**: a fully enclosed space of the insert, bounded by walls and dividers. One compartment can span several tiles (when a floor seam cuts through it). In the layout tree it is a cell (`c1`, `c2`…). Colour follows the printed piece (#123): compartments joined by a shared wall on one tile share one colour, and compartments a tile seam splits apart get distinct colours, wherever compartments are drawn: plan, 3D view (its floor and the wall faces looking into it; wall tops stay neutral), export mini plan, Home thumbnails, legend and guide pictures (`src/app/cellcolors.ts`). All tiles of a compartment share its colour. A new compartment gets a new colour only when a tile seam parts it from its neighbours (a seam divider, or **Fix** adding a divider on a floor seam); a plain divider on one tile keeps one colour on both sides.
_Avoid_: cell (code-only name), bin, pocket

**Wall segment**: the stretch of a divider between two walls that meet it (from either side), so it borders one compartment on each side and is named by that pair (`c4|c6`, low side first; `src/core/segments.ts`). A divider is always straight: its segments stay in line, and the stepped walls of older designs are dropped when they are opened (#278). On the plan a click on a wall selects the full wall, every time, and a seam both its walls; the plan and the 3D view mark the same wall (#180, `src/app/wallpick.ts`). A selected compartment's **edge** is its stretch of a wall; the plan doesn't drag edges on their own (#202), but on a seam divider an edge is the wall of its **printed piece** on that side (#167). The Size row's W and D move the wall picked beside them (#134): a divider inside the piece moves whole, as a drag does (#277). The plan merges two compartments across a divider (**Merge**) when the result is a rectangle; every compartment is one (older merged and notched ones are dropped when opened, #278). Two printed pieces across a seam merge from the seam selected (**Merge**) into one printed piece when they share a full edge (#219, #222, #226, #231, `mergePieces` in `src/core/free.ts`): every compartment keeps its size, the seam between them becomes a joined wall (seam mode Joined, no tile cut there), and all of them print as one piece (`piece` on each cell). Too big for the bed, the piece's tiles are planned again (a floor seam may cut through a compartment); the seam joins even where the plan then needs more tiles (#254), and the walls each piece joined stay joins, even where the piece is then too big for the bed (#253). Only where the seam can't join (it would move a neighbour's seam) does the seam stay and the key alone keep them one piece. Separate inside it, the joined wall included, parts it there again (`splitPieceKeys`), and compartments sharing the key print as one only while they meet. Not a cut segment of a **seam**.

**Crossing**: where two walls meet a third in line, one from each side of it, or across a tile seam. One wall runs through it (the divider higher in the tree), the other is two walls that move on their own. **Flipping** a crossing makes the other wall the one running through: the pair becomes one divider and the old one is cut in two (#179, `src/core/crossings.ts`). Across a tile seam (Split, or a divider the tile plan cuts) the seam always runs through. The plan marks no crossings (#202), and no wall is locked to another (#214); the crossing links, crossing cuts and part settings of older designs are dropped when they are opened (#278).

**Notch**: a finger cut-out centred on a divider, its depth a fraction of that divider's height. Seen from the side it is a **U** (straight sides into a round bottom), a **cove** (a flat floor, sides leaning out) or a **catenary** (a hanging chain), and its **lip**, where it meets the wall top, is rounded by a radius (`src/core/notch.ts`, #300). New designs get a cove with 3 mm lips; files saved before shapes open as a sharp U. A notch is cut from its own divider only, never the outer walls or a divider butting against it. A seam's notch goes in both its walls back to back. On a seam that parts more than two pieces, each **stretch** (between two of them) takes its own notch, centred on that stretch (`stretchNotches` on the design, named by the stretch's wall segment keys, #306), so the four seams round a crossing can each have one.

### Tiles and seams

**Tile**: a piece of geometry cut by a print seam so it fits the bed; one STL in the export. Named by its printed piece's letter and its number among that piece's tiles (`A.1`, `A.2`, `B.1`…, #122); `r1c1` grid ids stay inside the core. Tiles are not compartments and get no fill colour of their own where compartments are drawn. Per-tile colours appear only in the assembly map, and as a dot by a tile's id in the Selection tab (`src/app/tiles.ts`). The strip under the plan shows printed pieces, never tiles (#117) or single compartments (#125).
_Avoid_: part, section

**Piece**: compartments joined by dividers that aren't seams: its own box with four walls (#202). On a free layout (#214) each piece is a rectangle placed on its own, `free` on the root, with its own tree inside. Only a printed piece's own four walls move, by grips shown when one of its compartments is selected; dragged, a wall pushes or pulls only the pieces back to back with it or in its way, or opens or closes a **gap** (`pushPieceWall` in `src/core/free.ts`). Too big for the bed, a piece is cut into tiles along an **auto seam**, drawn as a seam like any other; on the plan only a **floor seam** is dashed (#209).

**Gap**: empty space in the drawer, between pieces or beside the drawer's wall, hatched on the plan, nothing printed there. On a tree it is an empty cell (`empty: true`); on a free layout it is wherever no piece's box stands, its id kept as it moves (`gaps` on the root). Every wall beside it is a tile seam. A gap under 5 mm closes. **Fill** makes it a new piece; **Grow** stretches a piece beside it over it.

**Seam**: where two tiles meet. A **tile seam** runs along a divider, which becomes two walls back to back, so it lies between two compartments. Each is a full wall thick, or half of one with **Seam walls** › Half, so the pair is one divider's thickness (`seamWall`). On a free layout every wall between two pieces, or beside a gap, is a seam, keeping its id, height and notch as the pieces move (`walls` on the root). A seam never drags on the plan (#214). Where Join or Merge applies, a tap on its line selects it (#224); any other seam's line does nothing. A seam that parts more than two pieces selects only the stretch tapped between two of them that share a full edge (`Selection.stretch`, #259), and Join there makes it a join: the crossing at each end of the stretch is flipped, so the stretch is a divider of its own (`isolateStretch` in `src/core/crossings.ts`), set Joined, and the two print as one piece; the rest of the seam stays as it was. Join always makes the two pieces one: where the tile plan would cut the joined piece again at another wall (too big for the bed), they join as Merge joins them (#259). A **floor seam** (forced) cuts through one compartment's floor, so both sides keep that compartment's colour.

**Seam mode**: a divider's say in tiling: **Auto** (the planner decides), **Split** (always cut there), **Joined** (never cut there). JSON and code write `auto` / `on` / `off`.

**Guillotine cut**: a straight cut right across the piece of the insert being cut; tiles come only from such cuts, one after another.

**Tile gap**: the space left between two tiles at a seam; each tile loses half of it.

**Printed piece**: compartments joined by shared walls on one tile, printed together; what a strip card shows, in its one colour (#125), lettered A, B, C… from the front left (#122) and keeping its letter as pieces split, merge and move; a new piece takes the first free letter (#230, `letters` on the design). A tile holds one piece; a piece spans several tiles across floor seams, and across the seams a **Merge** kept (#226, `piece` on a cell). Otherwise compartments a tile seam splits apart are separate pieces (`printedPieces` in `src/app/tilebar.ts`, grouping from `joinedGroups` in `src/app/cellcolors.ts`).
_Avoid_: piece alone where a planner rectangle or an exploded part could be meant

### Finishes

**Junction**: the finish (none, chamfer or round) on an inside corner where a divider meets a wall or another divider.

**Scoop**: a cove where the floor meets every wall, divider and junction. The guide and README call it Floor fillet › Scoop.
_Avoid_: fillet alone

**Top edge**: a chamfer or round band on edges facing open air at the rim and at each divider height, and along a notch's edges on each face of its divider open to a compartment; walls back to back at a seam, or two pieces' walls, meet square on top as one wall (#304), and a notch's edges stay square where a seam's walls face each other or a wall or junction finish stands against the face.

### Editor and output

**Strip**: the row of **printed piece** cards under the plan, plus an item per problem.

**Problem**: a reason a design does not generate; it blocks generating, unlike a **warning**.

**Warning**: something wrong with a generated design (`oversizeCompartment`, `tileTooLarge`, `seamNotPossible`); it never blocks export. **Fix** on a strip card applies the suggested edit.

**Problem badge**: the badge on a Home design card's thumbnail (#130). An orange count of the design's **warnings**, labelled "N warnings"; a red "!" when the design does not generate, with the sub line "Couldn't generate tiles". The red badge wins when both apply.

**Example**: a ready-made design on Home (cutlery tray, junk drawer…) that opens as a new, unsaved design with its own settings.
_Avoid_: template (code-only name)

**Exploded view**: the 3D view with tiles pulled apart along their seams.

**Assembly map**: the exported top-view SVG showing each tile in its tile colour with its id.

**Guide**: the in-app help pages, written in `docs/guide`.

**Host**: what stores designs and saves files for the app: the browser (`src/web/host.ts`) or the OrcaSlicer plugin in Python (`host/drawer_insert.py`).

**Bridge**: the request channel between the app and its host; inside OrcaSlicer it carries the version handshake (`hello`) and storage requests only, and both ends must share a bridge version.

**Plugin key**: the name OrcaSlicer files a plugin and its storage under; stays `drawer_insert` so saved designs carry over.

### Accounts

**Sync**: copying a signed-in user's designs between their machines through their account (`src/app/sync.ts`). Defaults for new designs never sync.

**Synced design**: a design with a copy in the account. Sign-out removes synced designs from the machine; they come back on the next sign-in.

**Not synced**: a design on this machine with no copy in the account: over the 20-design limit, over 256 KB, or kept by sign-out because it was never synced or its edits couldn't be pushed.

**Conflict copy**: the older of two copies of a design that changed on two machines before syncing, kept as "… (conflict)"; the newer keeps the name.

**Tombstone**: the server's record that a design was deleted, so every machine deletes it too; a tombstoned design can't be restored.
