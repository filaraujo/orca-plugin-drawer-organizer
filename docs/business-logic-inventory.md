# Business-logic inventory

Phase 1 of #127: the domain rules the code holds today, where each one lives, which tests cover it, and what looks inconsistent or duplicated. It describes the code at 0.7.2 (`00515fc`); it changes nothing. Phase 3 turned each area into an ADR, in [docs/adr/](adr/).

Terms (compartment, piece, tile, seam) are used as [GLOSSARY.md](../GLOSSARY.md) defines them. Paths are from the repo root; "untested" means no test asserts the rule directly (it may still run inside a broader test).

Areas:

1. [Design model, defaults and validation](#1-design-model-defaults-and-validation)
2. [Compartment layout](#2-compartment-layout)
3. [Dividers: height, notch, editing](#3-dividers-height-notch-editing)
4. [Tiles and print-bed seams](#4-tiles-and-print-bed-seams)
5. [Geometry and finishes](#5-geometry-and-finishes)
6. [Colour rules](#6-colour-rules)
7. [Bottom strip: piece cards and problems](#7-bottom-strip-piece-cards-and-problems)
8. [Plan, 3D view and thumbnails](#8-plan-3d-view-and-thumbnails)
9. [Editor session: edits, undo, autosave](#9-editor-session-edits-undo-autosave)
10. [Home: new design, examples, settings](#10-home-new-design-examples-settings)
11. [Persistence and schema](#11-persistence-and-schema)
12. [Export and assembly map](#12-export-and-assembly-map)
13. [Host bridge and the OrcaSlicer plugin](#13-host-bridge-and-the-orcaslicer-plugin)
14. [Guide and routes](#14-guide-and-routes)
15. [Build, version and release](#15-build-version-and-release)

Then: [cross-cutting inconsistencies](#cross-cutting-inconsistencies), [open questions](#open-questions), [proposed ADR topics](#proposed-adr-topics).

---

## 1. Design model, defaults and validation

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| D1 | A design is schema v1 JSON: drawer W×D×H, bed W×D, bed margin, clearance X/Y/Z, seam gap, wall, floor, corner radius, divider height or drop, default notch, junction, scoop, top edge, layout tree. | `src/core/design.ts:13` | `test/persist.test.ts:34` | |
| D2 | Built-in defaults: bed 256×256, margin 5, clearance 2 / 2 / 0, gap 0.2, wall 6, floor 3, radius 3, full-height dividers 5 mm below the rim, notch 25 mm × 50 %, round 2 mm junctions, no scoop, flat top edge (0.6 mm when set). | `src/core/design.ts:48` | `test/persist.test.ts:93`, `test/junctions.test.ts:41`, `test/notches.test.ts:26` | Mirrored by hand in `docs/guide/settings.md`. |
| D3 | A new design takes the user's defaults (`UserDefaults`, every setting except drawer, name and layout) and starts as one compartment `c1`. | `src/core/design.ts:83` | `test/persist.test.ts:137` | |
| D4 | "Keep as defaults" copies a design's settings, bed included. | `src/core/design.ts:111` | `test/persist.test.ts:144` | |
| D5 | Insert size = drawer − 2·clearance.x, − 2·clearance.y, − clearance.z. | `src/core/design.ts:155` | `test/generate.test.ts:36`, `:60` | Recomputed by hand in `src/app/newdesign.ts:8`. |
| D6 | Inner region = insert inset by one wall on each side. | `src/core/design.ts:164` | untested directly | |
| D7 | Sizes: drawer, bed, wall, floor must be > 0; margin, clearances, gap, radius, drop, junction size, scoop, top-edge size ≥ 0. | `src/core/design.ts:228` | `test/generate.test.ts:109`, `:114` | |
| D8 | The bed margin must leave a usable bed (2·margin < shorter bed side). | `src/core/design.ts:262` | untested | Same rule in the Home card, `src/app/newdesign.ts:49` (`test/newdesign.test.ts:64`). |
| D9 | Clearance must leave a tray; 2·wall < shorter insert side; floor < tray height; 2·radius ≤ shorter insert side. | `src/core/design.ts:266` | `test/generate.test.ts:120`, `:124`, `:129` | |
| D10 | Top-edge size ≤ half the wall; with half seam walls and a top edge on, ≤ a quarter (half a seam wall). | `src/core/design.ts:257` | `test/finishes.test.ts:152` | Junction size has no upper bound here; it is clamped instead (G7). |
| D11 | Validation reports every problem at once; layout and divider checks run only when the settings are clean. | `src/core/design.ts:207`, `:281` | `test/generate.test.ts:133` | So a layout problem can hide behind a setting problem until that one is fixed. |
| D12 | Problem strings start with the setting's JSON path and value (`wall 3 mm …`, `divider d2 …`); the UI parses them back with regexes to place them on fields and strip items. | `src/core/design.ts:207` | `test/designsections.test.ts:64`, `test/tilebar.test.ts:144` | Coupling by string format (X14). |

## 2. Compartment layout

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| L1 | The layout is a tree: a cell (`c<n>`) or a split on axis x (dividers run front-to-back) or y, with n ≥ 2 children and n − 1 dividers (`d<n>`). | `src/core/layout.ts:33`, `:102` | `test/layout.test.ts:127` | Code calls a compartment a "cell" (`Cell`, `cellId`, `cellcolors.ts`). |
| L2 | Divider positions are in *free space* (length minus divider thickness), as `{mm}` or `{ratio}`; ratios keep equal parts equal when the drawer is resized. | `src/core/layout.ts:1`, `:113` | `test/layout.test.ts:29`, `:45` | |
| L3 | Positions must rise strictly within (0, free); ids must be unique. | `src/core/layout.ts:85`, `:115` | `test/layout.test.ts:115`, `:121` | Core accepts any positive part; the 5 mm minimum is UI-only (L8). |
| L4 | Splitting a cell keeps its id on the first part; new cells and dividers take the next free numbers. | `src/core/layout.ts:190` | `test/layout.test.ts:53`, `test/cellcolors.test.ts:86` | Colours depend on this (C4). |
| L5 | Removing a divider merges its two neighbours into one empty cell with the first one's id; a split left with one child collapses. | `src/core/layout.ts:254` | `test/layout.test.ts:101` | Anything nested inside the neighbours is dropped. |
| L6 | A divider can be removed only when both its sides are single cells. | `src/core/layout.ts:313` | `test/editing.test.ts:51`–`:59` | |
| L7 | A divider moves only between its neighbours (or the split's ends). | `src/core/layout.ts:330` | `test/layout.test.ts:84` | |
| L8 | Split controls: Equal 2–12 parts, At mm (first or, typed in the second box, from the far wall), or Ratio a:b; each part must be ≥ 5 mm. | `src/app/split.ts:6`, `:35` | `test/split.test.ts:9`–`:64` | `MIN_PART_MM` lives in `src/app/placement.ts:5`. |
| L9 | Placing with the mouse: near one wall of the selected compartment a ghost divider runs away from it; it snaps to the centre or a parallel divider within 4 mm, else to 0.5 mm, and is refused if a part is under 5 mm. Edge zones are 12 mm, at most 20 % of the side. | `src/app/placement.ts:23`, `:62`, `:71` | `test/placement.test.ts:9`–`:76` | |
| L10 | A split preview shows divider centrelines for the typed spec. | `src/app/split.ts:64` | `test/split.test.ts:75`–`:88` | |
| L11 | When a divider has both, `mm` wins over `ratio`; any non-empty unique id is accepted; new ids count only the numeric part of `c`/`d` ids and ignore the rest. | `src/core/layout.ts:86`–`:88`, `:113`, `:164`–`:175` | untested | |
| L12 | Compartment size (#134): the Selection panel's Size section has a W and a D row, each only when a wall on that axis can move (L7) with every part it resizes ≥ 5 mm (L8); the right / back wall moves by default, or the one picked for that compartment this session. The size shown and typed is the seam-shrunk one (T11), and the 5 mm minimum holds for every part as shown: on commit the layout is rebuilt (auto seams re-planned) and the wall corrected until the shown size lands, up to 4 builds; a size that doesn't build says so, one the seams keep moving away from (not within 0.05 mm after 4 builds) is refused (#141), and so is one whose re-planned seam leaves any other part, resized or not, under 5 mm as shown (#142). A typed size fixes a ratio divider in mm; other ratio dividers stay. Beside the rows (layout M2), a 140 × 100 wall picker (E1): the compartment split into four diagonal zones, one per wall that can move, each with a chevron at its wall; the moving one's zone and wall teal, the neighbours' strip past it hatched. Click a zone (or Space / Enter, it is a radio group) to move that wall instead; one per axis. Drawer walls are thick lines with no zone. Only the invalid-value error shows under a row. The plan draws the moving wall teal with a teal band (18 px, 25 %) inside the compartment along it and hatches the other compartments it resizes; 3D colours the moving divider as a selected one. | `src/app/resize.ts`, `src/app/wallpicture.ts`, `src/core/layout.ts:363`, `:388`, `src/app/editor.ts:455`, `:1007` | `test/resize.test.ts`, `test/wallpicture.test.ts` | A compartment in a part placed by ratio further down resizes by that share of the move; a wall whose move doesn't change the size (its part fixed in mm further down) doesn't count. |

## 3. Dividers: height, notch, editing

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| H1 | A divider's height = its override, else the design's custom height, else rim − drop; never above the outer walls (silently capped). | `src/core/design.ts:137` | `test/heights.test.ts:38`, `:58`, `:85` | An override above the rim is accepted and capped, not reported. |
| H2 | Divider heights (override, default, rim − drop) must be above the floor. | `src/core/design.ts:275`, `:285` | `test/heights.test.ts:52`, `:107` | |
| H3 | A height override is stored on the divider; clearing it removes the key. | `src/core/layout.ts:225` | `test/heights.test.ts:78` | Turning one on starts at the current height to 0.1 mm (`src/app/editor.ts:1020`). |
| H4 | Picking Custom height starts at max(10, round(old ?? 40)) mm. | `src/app/components/Properties/Properties.tsx:141` | untested | Magic numbers, UI-only. |
| N1 | A notch is on when the divider has a `notch` object; its missing fields take the design's default notch. | `src/core/layout.ts:24`, `src/core/design.ts:146` | `test/notches.test.ts:49`, `:94` | |
| N2 | Notch depth = ratio × the divider's own height; the U's bottom corners have radius min(width/2, depth). | `src/core/design.ts:150`, `src/core/index.ts:187` | `test/notches.test.ts:37`, `:62` | |
| N3 | A notch must be narrower than its divider and stop above the floor; ratio strictly in (0, 1). | `src/core/design.ts:183`, `:143` | `test/notches.test.ts:101` | The inspector's error says "Between 1 and 99 %" (`src/app/editor.ts:1037`); the core accepts 0.5 % or 99.9 %. |
| N4 | A notch cuts only its own divider's pieces (both walls of a seam divider) and any junction finish touching it, never outer walls or butting dividers. | `src/core/index.ts:253`, `:277` | `test/notches.test.ts:71`, `:84`, `test/junctions.test.ts:108` | |
| E1 | Seam mode per divider, code and JSON only: `auto` (absent in JSON, the tile plan decides), `on` (a wall seam, set by Separate), `off` (a divider, never cut). | `src/core/layout.ts:13`, `:212`, `src/app/editor.ts:1094` | `test/seams.test.ts:46`, `:56` | Naming differs between JSON and UI (X1). |
| E2 | Setting `on` also sets `on` on every divider its ends meet, recursively, so the seam can cross a whole tile. | `src/core/layout.ts:295`, `src/app/editor.ts:1102` | `test/editing.test.ts:18`, `:27`, `test/seams.test.ts:93` | Setting `off` or `auto` does not undo those. |
| E3 | Removing a divider selects the merged compartment. | `src/app/editor.ts:1111` | untested | |

## 4. Tiles and print-bed seams

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| T1 | Usable bed = bed − 2·margin on each axis; a piece fits flat or turned 90°. | `src/core/index.ts:210`, `src/core/tiles.ts:90` | `test/tiles.test.ts:18`, `:54` | "Usable bed" is recomputed in 4 places (X4). |
| T2 | Tiles come from guillotine cuts across the whole piece being cut. | `src/core/tiles.ts:1` | `test/tiles.test.ts:77` | |
| T3 | A divider can carry a seam through a piece only if it spans the piece's whole inside (ends on walls or seams). | `src/core/tiles.ts:104` | `test/tiles.test.ts:77` | |
| T4 | A compartment larger than the usable bed (with its walls) gets a floor seam: tried on the fewest equal parts of the compartment and on bed-length grids from either insert edge. | `src/core/tiles.ts:128` | `test/seams.test.ts:134`, `:160`, `:193` | |
| T5 | A floor seam that would land within wall + gap of a parallel divider moves to that divider's centre ± (wall + gap + 0.05 mm), toward the edge it was measured from, up to 8 times. | `src/core/tiles.ts:171`, `:176` | `test/seams.test.ts:215`, `:260` | |
| T6 | Plan ranking, in order: fewest uncut `on` dividers, least oversized area, fewest floor seams, fewest tiles, shortest floor seams, largest smallest tile. | `src/core/tiles.ts:201` | `test/tiles.test.ts:63`, `test/seams.test.ts:78`, `:175` | Fewer tiles beats shorter floor seams, so a floor seam may run on through compartments that fit. |
| T7 | `on` dividers are always cut when the layout allows, even if everything fits; `off` dividers are never cut. | `src/core/tiles.ts:219`, `:223` | `test/seams.test.ts:64`, `:78` | |
| T8 | Each tile loses half the seam gap on every seam edge. | `src/core/tiles.ts:83` | `test/tiles.test.ts:25` | |
| T9 | Tile ids `r<row>c<col>`: rows from the front, starts within wall + gap share a row; columns left to right. | `src/core/tiles.ts:256` | `test/seams.test.ts:230` | Shown and exported as `<piece letter>.<n>` (`withTileNames`, #122, X2). |
| T10 | A seam along a divider doubles it: two walls, one per tile, around the gap, only along the cut span; each a full wall, or half a wall with `seamWall: "half"` (`seamWallThickness`). | `src/core/index.ts:214`, `:245` | `test/tiles.test.ts:25`, `test/seams.test.ts:248`, `test/heights.test.ts:92` | |
| T11 | A compartment beside a divider seam reports its inner size shrunk by `seamShare` on that side, once per side: (wall + gap)/2 with full seam walls, gap/2 with half. | `src/core/index.ts:578` | `test/tilebar.test.ts:248` | Shown as an underlined "shrunk" label (`src/app/legend.ts:21`). |
| T12 | Warnings: `oversizeCompartment` once per compartment and axis, for every oversized compartment a floor seam line crosses (#117); `seamNotPossible` for an `on` divider cut nowhere; `tileTooLarge` per unfit tile. | `src/core/index.ts:399`–`:450`, `src/core/tiles.ts:271` | `test/seams.test.ts:108`, `:120`, `:205`, `:276`, `:290` | |
| T13 | Warnings never block export: every tile still gets an STL. | `src/core/index.ts:374` | `test/seams.test.ts:120`, `:299` | |
| T14 | A turned tile is rotated 90° about Z so it drops onto the bed as printed. | `src/core/index.ts:379` | `test/tiles.test.ts:54` | |
| T15 | The planner is deterministic. | `src/core/tiles.ts:213` | `test/tiles.test.ts:101`, `test/persist.test.ts:34` | |
| T16 | Home's estimate: a grid of usable-bed tiles, either way round; ignores dividers and walls. | `src/app/newdesign.ts:7` | `test/newdesign.test.ts:6`–`:20` | Can differ from what `generate()` makes. |
| T17 | Forced floor seams add no walls: compartments shrink only beside divider seams. | `src/core/index.ts:452`, `:466`–`:467` | untested directly | |

## 5. Geometry and finishes

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| G1 | The tray is a rounded box minus a pocket (radius − wall inside); the pocket runs 1 mm past the top. | `src/core/index.ts:203` | `test/generate.test.ts:36`, `:65` | |
| G2 | Dividers stand on the tray bottom at their height, a wall thick, centred on their line. | `src/core/index.ts:218` | `test/layout.test.ts:29` | |
| G3 | On a straight stretch a divider end runs half a wall into the outer wall; in a rounded corner it is trimmed to the outline. | `src/core/index.ts:224` | `test/generate.test.ts:83` | |
| G4 | Junction finish (none/chamfer/round) on every inside corner where a divider meets a wall or divider; corners between two outer walls are left to the corner radius. | `src/core/index.ts:530` | `test/junctions.test.ts:45`–`:57` | |
| G5 | A junction finish is as tall as the lower of its two faces. | `src/core/index.ts:563` | `test/junctions.test.ts:63`, `:72` | |
| G6 | At a seam, the junction moves with the doubled wall's face. | `src/core/index.ts:546` | `test/junctions.test.ts:99` | |
| G7 | Junction size is capped at 0.45 × the compartment's shorter side, silently. | `src/core/index.ts:552` | `test/junctions.test.ts:117` | No warning, unlike other over-size settings. |
| G8 | Scoop: a cove of radius r where the floor meets every wall, divider and junction, built in ~0.2 mm layers (4–40), layers within 0.1 mm sharing one hollow, bands under 0.01 mm dropped. | `src/core/index.ts:296`, `:124`–`:134`, `:480` | `test/finishes.test.ts:41`–`:75` | |
| G9 | The scoop must stay below the rim and below every divider top. | `src/core/design.ts:271`, `:289` | `test/finishes.test.ts:82`, `:90` | |
| G10 | Top edge: at the rim and each divider height, edges facing open air lose a chamfer or round band; taller material it meets is left alone; done per tile so seam ends are finished too. A notch's edges on each divider face open to a compartment get the same band (not the faces a seam puts back to back), stopping short of the divider's middle. | `src/core/index.ts:328` | `test/finishes.test.ts:106`–`:145` | |
| G11 | STL: binary, little-endian; triangles whose corners weld at float32 are dropped. | `src/core/stl.ts:14` | `test/stl.test.ts:26`, `:33` | |
| G12 | Every tile mesh is manifold with any mix of seams, notches, junctions, scoop and top edge. | `src/core/index.ts` | `test/finishes.test.ts:123`, `:138`, `test/junctions.test.ts:87` | |
| G13 | Phase timing (`onPhase`) is opt-in and doesn't change output; a loose time budget per template. | `src/core/index.ts:112`, `:157` | `test/profile.test.ts:14`, `:33`, `:65` | |
| G14 | A divider drag shows rough frames (no scoop, flat top) when finishes are on, and the full build on release. | `src/app/editor.ts:161`, `:224` | untested | |

## 6. Colour rules

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| C1 | Compartment palette: 10 tint/solid pairs, no greys, none shared with the tile palette, c1 far from tile 1. | `src/app/cellcolors.ts:23` | `test/cellcolors.test.ts:18`–`:52` | |
| C2 | Past the palette, extra hues 137.5° apart, stronger than the palette. | `src/app/cellcolors.ts:49` | `test/cellcolors.test.ts:37`, `:100` | |
| C3 | Colour follows the piece (#123): neighbours (one wall apart, +0.5 mm slack) on a shared tile are joined; a seam divider parts them; a floor seam never does. | `src/app/cellcolors.ts:60`, `:84` | `test/joinedcolors.test.ts:18`–`:66` | Without tiles (design doesn't generate) each compartment is its own group. |
| C4 | A group starts at the palette slot of its lowest id's number and moves to the next slot no already-coloured neighbour holds; lower ids first; so colours stay put through splits and merges. | `src/app/cellcolors.ts:120` | `test/cellcolors.test.ts:69`–`:112` | |
| C5 | Neighbouring groups never share a colour. | `src/app/cellcolors.ts:133` | `test/cellcolors.test.ts:73`, `test/joinedcolors.test.ts:44` | |
| C6 | One entry point (`pieceColoredCells`) colours plan, 3D, strip, Home thumbnails, export mini plan and guide pictures. | `src/app/cellcolors.ts:174` | `test/thumb.test.ts:28`, `test/exportpop.test.ts:75`, `test/tilebar.test.ts:46` | Legend swatches use `CELL_PALETTE` directly (`src/app/legend.ts:46`). |
| C7 | Tile palette (8 colours, cycling) shows only in the assembly map and as a dot by a tile id in the Selection tab. | `src/app/tiles.ts:15`, `src/app/editor.ts:782` | untested (`test/cellcolors.test.ts:18` only checks the two palettes don't overlap) | With more than 8 tiles colours repeat, maybe on neighbours. |
| C8 | 3D: floors take their compartment's colour; side faces take the colour of the compartment they look into, greyed (0.26 / 0.42 toward grey by axis); tops are ink; unclaimed floors white. | `src/app/modelface.ts:41`, `:111`, `:304` | `test/modelface.test.ts:12`–`:160`, `test/wallcolors.test.ts:46`–`:102` | |
| C9 | A wall face above a lower divider is cut at the divider line so each half takes the compartment in front of it (#118). | `src/app/modelface.ts:195`, `:264` | `test/wallcolors.test.ts:128`, `:149` | |
| C10 | Selection: the selected divider is teal; the selected compartment's floor and faces are its colour under 22 % teal. | `src/app/modelface.ts:83`, `:104` | `test/modelface.test.ts:64`, `:113`, `test/wallcolors.test.ts:79` | |
| C11 | A strip card with a problem is orange/red (`problemModelColors`), else the piece colour. | `src/app/itemModel.ts:61`, `src/app/tilebar.ts:225` | `test/tilebar.test.ts:58` | |

## 7. Bottom strip: piece cards and problems

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| S1 | One card per piece (#125), never per tile (#117) or per compartment. | `src/app/tilebar.ts:135`, `:164` | `test/tilebar.test.ts:162`–`:217` | The test at `test/tilebar.test.ts:30` still says "one card per compartment". |
| S2 | Piece letter A, B… (then AA, AB…), in order of row = rank of its front edge among pieces, column = rank of its left edge within that row, as laid out (before seam shrink), to 0.1 mm; a piece keeps the letter its compartments were given (`Design.letters`, #230), a new one takes the first free letter in that order. | `src/app/tilebar.ts` (`pieceNames`) | `test/tilebar.test.ts:38`, `:79`, `:234` | Tiles are named `<letter>.<n>` after their piece, numbered in tile order (#122). |
| S3 | A card shows W × D after seams, the tray height and a little 3D model with the piece's inner dividers. | `src/app/tilebar.ts:181`, `:212` | `test/tilebar.test.ts:38`, `:162`, `test/itemmodel.test.ts:63` | Height is the rim even when all dividers are lower. |
| S4 | `oversizeCompartment` goes on the piece holding the compartment; Fix adds a divider on the first floor seam line (toast says where). | `src/app/tilebar.ts:74` | `test/tilebar.test.ts:58`, `:68`, `:106`, `test/editing.test.ts:35` | Only the first of several lines is fixed per click. |
| S5 | `tileTooLarge` goes once on each piece on that tile; Fix sets `off` dividers inside the tile back to `auto` (no Fix if none). | `src/app/tilebar.ts:55`, `:193` | `test/tilebar.test.ts:98` | |
| S6 | `seamNotPossible` gets its own divider item after the cards; Fix sets it back to `auto`. | `src/app/tilebar.ts:85`, `:200` | `test/tilebar.test.ts:114` | |
| S7 | An invalid design shows one item per problem, labelled from the problem text; no cards, no Fix. | `src/app/tilebar.ts:95`, `:165` | `test/tilebar.test.ts:137`–`:153` | |
| S8 | A new warning kind fails the build until the strip handles it (`never` check). | `src/app/tilebar.ts:207` | typecheck | |
| S9 | Clicking a card selects every compartment of its piece. | `src/app/editor.ts:503` | `test/tilebar.test.ts:260` | |

## 8. Plan, 3D view and thumbnails

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| V1 | Front at the bottom everywhere (plan, thumbnails, mini plan, assembly map). | `src/app/plan.ts:1`, `src/app/thumb.ts:1`, `src/app/tiles.ts:31` | `test/camera.test.ts:8` | |
| V2 | Every tile is drawn as its own piece: a white 5 px gap on each seam, walled all round except along a floor seam, with ticks at its ends. | `src/app/tileshape.ts:40`, `:150`, `src/app/plan.ts:334` | `test/tileshape.test.ts:17`–`:90` | |
| V3 | A seam divider draws no line of its own; plain dividers draw a dark bar; notches grey; custom heights a bare "H40". | `src/app/plan.ts:255`, `:325`, `src/app/thumb.ts:93` | `test/thumb.test.ts:61`, `:71` | |
| V4 | Tile ids show only with more than one tile, or a single tile too large. | `src/app/editor.ts:425` | untested | The legend's seam mark follows the same rule (`test/legend.test.ts:31`, `:35`). |
| V5 | Legend lists only the marks drawn (wall seam, floor seam, notch, custom height, shrunk size); hovering one highlights it. | `src/app/legend.ts:24` | `test/legend.test.ts:6`–`:52` | |
| V6 | Exploded view: band i of n slides (i − (n−1)/2)·2·45/(n−1) mm; neighbours across a cut always part. | `src/app/pieces.ts:43` | `test/pieces.test.ts:12`–`:109` | |
| V7 | Editing only at rest at Top in Plan mode; 3D enters at yaw −28°, pitch 38°; pitch 5–90°; camera eases 380 ms; explode 250 ms. | `src/app/viewstate.ts:51`, `:92` | `test/viewstate.test.ts:5`–`:172` | |
| V8 | The 3D layer fades in over the first 20° of tilt, labels out over 10°; zoom 50–800 %; layer gap 0–160 mm in 5 mm steps. | `src/app/camera.ts:82`, `:106`, `src/app/zoom.ts:3` | `test/camera.test.ts:69`, `:84`, `:91`, `test/zoom.test.ts:10` | |
| V9 | Home thumbnail: generated plan; if the design doesn't generate, the drawer outline only (#130), no tile count. | `src/app/thumb.ts:151` | `test/thumb.test.ts:21`–`:81`, `test/thumb-fallback.test.ts:7` | |
| V10 | A design that doesn't generate is summarized `failed: true`; Home shows it a red "!" badge and "Couldn't generate tiles" (#130). | `src/app/thumb.ts:169`, `src/app/designstatus.ts` | `test/thumb-fallback.test.ts:7`, `test/designstatus.test.ts` | |

## 9. Editor session: edits, undo, autosave

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| R1 | A candidate design is kept only if it generates, unless forced, which shows its problems instead. | `src/app/editor.ts:159` | untested (`test:web` smoke) | |
| R2 | Drags snap to 0.5 mm (mm dividers) or 0.5 % (ratio dividers); a click without movement never re-snaps. | `src/app/editor.ts:211` | untested | |
| R3 | Typed position, height, notch and compartment size values that don't generate are kept with an error and the valid range; Esc puts a typed size back. | `src/app/editor.ts:963`, `:1007`, `:1037`, `:1007` | untested | |
| R4 | Design-tab typing collects in a draft, applied after 150 ms. | `src/app/editor.ts:248` | untested | |
| R5 | Undo history is whole-design snapshots, one per finished edit; the same state twice is no step; opening a design resets it. | `src/core/history.ts:17`, `src/app/editor.ts:263` | `test/history.test.ts:5`–`:45` | |
| R6 | Autosave 600 ms after a change, one save at a time; opening is not a change, but a new (unsaved) design saves at once. | `src/app/editor.ts:300`, `:1374` | untested | |
| R7 | F1 and ? go to the guide's "Lay out compartments" section and offer *Back to <design>*. | `src/app/editor.ts:1337`, `src/app/guidelinks.ts:25` | `test/guide.test.ts:80` | |
| R8 | Ctrl/Cmd+Z undo, Ctrl+Y or Shift+Z redo, Delete or Backspace removes the selected divider (only when editable). | `src/app/editor.ts:1342`, `:1358` | untested | |

## 10. Home: new design, examples, settings

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| M1 | New design: drawer W, D ≥ 40 mm, H ≥ 10 mm, bed ≥ 50 × 50 and room after the margin; blank fields block Create without an error. | `src/app/newdesign.ts:19`, `:30` | `test/newdesign.test.ts:28`–`:64` | UI-only minimums; a loaded file may be smaller. |
| M2 | The new-design bed follows Settings until typed in; an empty name becomes "New design". | `src/app/home.ts:96`, `:166` | untested | |
| M3 | Five examples (cutlery tray, junk drawer, spice rows, bits and drivers, desk stationery) open as new unsaved designs with their own settings. | `src/app/templates.ts:15`, `src/app/home.ts:205` | `test/templates.test.ts:12`, `:36` | Examples ignore the user's defaults (open question Q5). |
| M4 | Settings save field by field; a blank or bad value falls back to the built-in default. | `src/app/home.ts:336`, `src/core/persist.ts:67` | `test/persist.test.ts:156` | |
| M5 | Scoop picked after None comes back at the last scoop size (8 mm at first). | `src/app/home.ts:331`, `src/app/editor.ts:101`, `src/app/components/Properties/Properties.tsx:188` | untested | Same constant in two files. |
| M6 | Duplicate saves "<name> copy" as a new design; opening a file makes a new design. | `src/app/main.ts:108`, `:101` | untested | |
| M7 | Delete in the ⋯ menu needs a second click within a few seconds. | `src/app/home.ts:233` | untested | |

## 11. Persistence and schema

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| P1 | Serialised as 2-space JSON plus newline; same design, same text. | `src/core/persist.ts:20` | `test/persist.test.ts:34` | |
| P2 | Loading never validates geometry, so an invalid design still opens and shows its problems. | `src/core/persist.ts:3` | `test/thumb-fallback.test.ts:7` | |
| P3 | Missing `schemaVersion` is 0; newer versions are refused with "update the plugin"; migrations run one version at a time (none exist yet). | `src/core/persist.ts:17`, `:25` | `test/persist.test.ts:117`, `:128` | |
| P4 | Fields added within v1 fill on load to keep old files as they were: dividerDrop 0 (full height), junction none, scoop 0, flat top, default notch, `defaultDividerHeight` null. | `src/core/persist.ts:53` | `test/persist.test.ts:49`–`:98` | Fallbacks differ from `DEFAULTS` on purpose (dividerDrop, junction). |
| P5 | Stored defaults load field by field, each invalid one falling back. | `src/core/persist.ts:67` | `test/persist.test.ts:84`, `:111`, `:156` | |

## 12. Export and assembly map

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| X1e | Files: `<name>_<tileId>.stl` per picked tile (`<name>.stl` for a one-tile design), `<name>_map.svg` (never for one tile), `<name>.json`. | `src/app/exportfiles.ts:14` | `test/exportfiles.test.ts:13`–`:25` | |
| X2e | File names are composed (NFC), then keep letters and digits of any script, space, `_ - .`; others become `_`; leading and trailing spaces and dots are trimmed; empty becomes "drawer". The host accepts the same set. | `src/app/exportfiles.ts:9`, `src/web/host.ts:43` | `test/exportfiles.test.ts:30`, `:36`, `test/webhost.test.ts:92` | Fixed in #129 (X6). |
| X3e | The popover title and count match the files written; nothing picked disables Export. | `src/app/exportpop.ts:20` | `test/exportpop.test.ts:14`–`:47` | |
| X4e | Export saves the design first, then downloads one zip named after the design. | `src/app/editor.ts:1308`, `src/web/host.ts:159` | `test/webhost.test.ts:76` | |
| X5e | The map remembers its last choice; an export opened from a tile would start without it. | `src/app/editor.ts:1245` | untested | `openExport` is only ever called with `null`, so `fromTile` is dead since tile cards went (#117). |
| X6e | Assembly map: top view, 2 px/mm, each tile in its tile colour with id, size and "printed rotated 90°". | `src/app/tiles.ts:32` | untested | Insert size taken from tile footprints (`src/app/editor.ts:1314`), not `insertSize`. |
| X7e | Zip: stored (no compression), UTF-8 names, DOS timestamps. | `src/web/zip.ts:34` | `test/zip.test.ts:35`–`:50` | |
| X8e | Export starts with the map on and the design file off; after each regenerate the picked tiles are filtered to the tiles that still exist. | `src/app/editor.ts:117`, `:176` | untested | |

## 13. Host bridge and the OrcaSlicer plugin

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| B1 | The app talks to one host through `call(type, payload)`, made in the same turn so a file picker keeps the click. | `src/app/bridge.ts:22` | untested | |
| B2 | Browser host: designs and settings in `localStorage` under stable `drawer-organizer/…` keys; list newest first. | `src/web/host.ts:29`, `:110` | `test/webhost.test.ts:30`, `:69` | |
| B3 | A design write must be a JSON object under 1 M characters; the design is written before the index, and a failed index write removes a new design. | `src/web/host.ts:53`, `:120` | `test/webhost.test.ts:49`, `:57` | Comment says "same check as the Python host", but Python allows 5 MB (X5). |
| B4 | Inside OrcaSlicer, only `hello`, list/read/write/delete design and get/set defaults go to Python; export and open-file stay in the page. | `src/web/orca.ts:24`, `src/web/host.ts:105` | `test/webhost.test.ts:96`, `:105`, `:138`, `:154` | |
| B5 | `hello` checks `bridgeVersion` (1); on a mismatch the app says to update the plugin and stores nothing through it. | `src/web/orca.ts:21`, `src/web/host.ts:93`, `host/drawer_insert.py:53` | `test/webhost.test.ts:164`, `test/build.test.ts:54` | Version kept in two files by hand. |
| B6 | A plugin request with no reply fails after 10 s with a message saying what to do. | `src/web/orca.ts:35`, `:43` | `test/webhost.test.ts:174`, `:196` | |
| B7 | Python stores `<storage>/designs/<id>.json` and `settings.json` (`defaults` key, older keys kept); writes are atomic (tmp + replace). | `host/drawer_insert.py:60`–`:184` | `test/host/smoke.py:56`, `:84` | |
| B8 | Python ids: `[A-Za-z0-9_-]{1,64}`, new ones `YYYYmmdd-HHMMSS-<hex6>`. | `host/drawer_insert.py:99`, `:170` | `test/host/smoke.py:56` | Browser ids are base36 time + random (`src/web/host.ts:88`). |
| B9 | Python caps: 5 MB per design, 1000 designs, 200 MB in all; overwrites still work. | `host/drawer_insert.py:100`, `:125` | `test/host/smoke.py:96` | |
| B10 | One-time copy from the old `drawer_insert` storage into an empty new one (from-file or hub install); never overwrites; resumable; done marker. | `host/drawer_insert.py:197`–`:314` | `test/host/smoke.py:116`–`:211` | |
| B11 | The tab starts on an inline page that moves to `APP_URL` only once it answers (15 s), else offers Try again / Open anyway. | `host/drawer_insert.py:346` | `test/host/smoke.py:27`, `test/build.test.ts:41` | |
| B12 | `DRAWER_INSERT_APP_URL` overrides the URL only if it is http(s). | `host/drawer_insert.py:39` | `test/host/smoke.py:35` | |
| B13 | The plugin never lets the tab die: errors become `{ok:false}` replies; JSON-text messages are parsed. | `host/drawer_insert.py:402` | `test/host/smoke.py:44` | |
| B14 | Opening a design file over 1 M characters is refused in the browser host. | `src/web/host.ts:156` | untested | B3 and X5 cover writes only. |
| B15 | The page's bridge parses JSON-text replies and drops non-reply, unknown-id and late replies. | `src/web/orca.ts:46`–`:58` | partly, `test/webhost.test.ts:174` | |
| B16 | Python's list skips files whose name isn't a valid id, shows an unreadable design as "<id> (unreadable)", and sorts newest first, ties by id. | `host/drawer_insert.py:138`–`:158` | `test/host/smoke.py:56` | |

## 14. Guide and routes

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| U1 | URLs: `<base>` is Home, `<base>guide[/<page>][#section]` a guide page; `/help…` and trailing slashes redirect to the guide's own URL; any other path opens Home at `/`. | `src/app/route.ts:28`, `:40` | `test/route.test.ts:5`–`:55` | |
| U2 | An unknown guide page keeps its URL and says so. | `src/app/route.ts:3`, `src/app/components/Guide/Guide.tsx:74` | `test/route.test.ts:48` | |
| U3 | The URL follows the app only over http(s); a file:// page (preview) keeps its own. | `src/app/main.ts:24` | untested | |
| U4 | Guide pages are `docs/guide` Markdown in a fixed order, built to HTML at build time: pictures inlined, page links become routes, other sites become copy-the-address text, raw HTML refused. | `scripts/build/guide-pages.ts:10`, `:38` | `test/guide.test.ts:44`–`:86` | |
| U5 | In OrcaSlicer's tab the app handles every guide-link click (a new window would reload the tab). | `src/app/guidelinks.ts:22` | `test/guide.test.ts:98`–`:107` | |
| U6 | Contextual links (F1, "How to measure", Settings sections) land on sections that exist. | `src/app/guidelinks.ts:25` | `test/guide.test.ts:80` | |
| U7 | Guide pictures are drawn from the real generator; CI fails if they drift. | `scripts/guide/main.ts:1` | CI `guide-images -- --check` | |

## 15. Build, version and release

| # | Rule | Where | Tests | Notes |
|---|---|---|---|---|
| K1 | `package.json` `version` is the only version, stamped into the plugin header and the app. | `scripts/build/plugin.mjs:29`, `scripts/build/web.mjs:31`, `src/app/version.ts:4` | `test/build.test.ts:22`, `:88`, `test/version.test.ts:13`, `:24` | |
| K2 | Plugin file `drawer-organizer_any.py` (one file for every OS); plugin key stays `drawer_insert`. | `scripts/build/plugin.mjs:20`, `:52` | `test/build.test.ts:60`, `:66` | |
| K3 | App URL must be http(s) with no spaces or quotes, at build and at run time. | `scripts/build/plugin.mjs:24`, `host/drawer_insert.py:36` | `test/build.test.ts:47`, `test/host/smoke.py:35` | Same regex in JavaScript and Python. |
| K4 | `install-plugin` installs as `drawer_insert/drawer_insert.py` and removes dialog-installed copies (duplicate-key rule). | `scripts/build/plugin.mjs:36` | `test/build.test.ts:75` | |
| K5 | The web build is a page per route, all sharing one script, its CSS and the WASM, hashed under `/assets`, with no lazy chunk (ADR 0032). | `vite.config.ts:1` | `test/build.test.ts:92` | |
| K6 | Release notes are the version's `CHANGELOG.md` section; a release needs one. | `scripts/release-notes.ts` | `test/release-notes.test.ts:10`–`:20` | |

---

## Cross-cutting inconsistencies

| # | What | Where |
|---|---|---|
| X1 | Seam modes are `auto` / `on` / `off` in JSON and code, "seam on/off" in core warning text; the UI no longer names them (Separate, Join, auto seams), and the old **Auto / Split / Joined** names are gone. Floor finish is `scoop` in code, **Floor fillet → Scoop** in the guide, "Floor › Scoop" in editor comments. A compartment is a `cell` in code. | `src/core/layout.ts:13`, `src/app/editor.ts:1094`, `src/core/index.ts:437`, `docs/guide/settings.md` |
| X2 | Fixed (#122): tile ids and piece names shared the `r1c1` format with different rules, so card `r1c2` need not be on tile `r1c2`. Pieces are now lettered A, B…, and tiles named after their piece, A.1, A.2…; core keeps `r1c1` grid ids internally. | `src/core/tiles.ts:256`, `src/app/tilebar.ts:143` |
| X3 | Three different `Piece` types: planner rectangle (`src/core/tiles.ts:18`), exploded part of a tile (`src/app/pieces.ts:13`), the lettered piece (`src/app/tilebar.ts:117`). | as listed |
| X4 | "Usable bed" (bed − 2·margin) computed in four places; "insert size" recomputed in the tile estimate; assembly-map insert from tile footprints. | `src/core/index.ts:210`, `src/app/tilebar.ts:52`, `src/app/newdesign.ts:10`–`:11`, `src/core/tiles.ts:95` (bed short/long); insert size in `src/app/newdesign.ts:8`; map insert in `src/app/editor.ts:1314`. `src/core/design.ts:262` checks the same margin as 2·margin < shorter side. |
| X5 | Design size limit: 1 M UTF-16 characters in the browser host vs 5 MB UTF-8 in Python, though the browser code calls it "the same check". | `src/web/host.ts:40`, `:52`, `host/drawer_insert.py:100` |
| X6 | Fixed (#129): `safeFileName` keeps any Unicode letter or digit, but the host's `SAFE_NAME` was ASCII `\w`, so exporting a design named e.g. "Gewürze" failed with "Unsafe file name" on both hosts (export never goes through Python, B4). `SAFE_NAME` now accepts `\p{L}\p{N}`, and `safeFileName` composes accents first. | `src/app/exportfiles.ts:10`, `src/web/host.ts:42`, `:164` |
| X7 | UI-only limits the core doesn't hold: the 5 mm minimum part (split controls and mouse placement only) and the new-design minimums (40 / 10 / 50 mm). A loaded file, or a divider dragged or typed, can go below them and still generate. Moved wall segments (#148) are the exception: the core refuses one that leaves under 5 mm in a compartment beside it, or of a wall its jog trims. Two numbers look like limits but aren't: the notch error text "Between 1 and 99 %" shows only after the core rejects a value (0.5 % is accepted), and 10 mm is only the starting value when Custom height is picked (the box takes any positive value). | `src/app/placement.ts:5`, `src/app/split.ts:36`, `src/app/newdesign.ts:19`; not limits: `src/app/editor.ts:1036`–`:1037`, `src/app/components/Properties/Properties.tsx:141`, `:101` |
| X8 | Silent clamps vs errors: divider height above the rim and junction size are clamped; top-edge size, scoop and notch are rejected. | `src/core/design.ts:139`, `src/core/index.ts:552`, `src/core/design.ts:257` |
| X9 | Duplicated helpers: `overlaps` (`src/app/cellcolors.ts:75`, `src/app/tilebar.ts:103`), id number (`idNumber` → NaN vs `idNum` → Infinity, `src/app/cellcolors.ts:69`, `src/app/tilebar.ts:109`), `rgb`/`mix` (`src/app/itemModel.ts:63`, `src/app/modelface.ts:88`), comma-decimal parsing (`src/app/components/Properties/Properties.tsx:13`, `src/app/editor.ts:773`, `src/app/home.ts:106`, `src/app/split.ts:20`), `lastScoop = 8` (`src/app/home.ts:331`, `src/app/editor.ts:101`). | as listed |
| X10 | Tolerances differ per module: 1e-6 mm in core and `pieces.ts`, 0.01 mm in `cellcolors.ts` and `tilebar.ts`, 0.5 mm `SAME_CUT`/`ON_EDGE`, 0.1 mm piece naming. | as listed |
| X11 | Stale comments and test names: `exportpop.ts:47` "one colour per compartment" (now per piece); `itemModel.ts:1` "floor in the tile tint"; `editor.ts:1248` "From a tile in the tiles bar" (dead path); `test/tilebar.test.ts:30` "one card per compartment, never one per tile". | as listed |
| X12 | Kept in two languages by hand: the bridge version (TypeScript and Python) and the app-URL regex (JavaScript build script and Python). Design ids have a rule only in Python (`_DESIGN_ID`); the browser host never validates ids and makes its own base36 ones (B8). | `src/web/orca.ts:21`, `host/drawer_insert.py:53`; `scripts/build/plugin.mjs:24`, `host/drawer_insert.py:36`; `host/drawer_insert.py:99`, `src/web/host.ts:88` |
| X13 | Plugin naming: the product is "Drawer Organizer", but the key is `drawer_insert`, the classes `DrawerInsertPage`/`DrawerInsertPlugin` and the env var `DRAWER_INSERT_APP_URL`. The key is a documented compatibility rule (storage is keyed by it): explained in `scripts/build/plugin.mjs:40`–`:44` and `host/drawer_insert.py:186`–`:195`, asserted by `test/build.test.ts:66`. The class and env-var names follow the old name without a stated reason. The bundle base `file:///drawer-insert/` is arbitrary ("any valid base works"). | `host/drawer_insert.py:393`, `:417`, `:39`; `scripts/build/web.mjs:29`–`:30` |
| X14 | Core problem strings are an interface: the UI parses problem text back with regexes (D12). The core's long warning `message`s, used nowhere, were removed (#131); warnings now carry only a kind and ids. | `src/app/designsections.ts:45`, `src/app/tilebar.ts:96` |

## Open questions

1. **Unicode export names (X6).** Decided in #129: the host accepts Unicode letters and digits, matching `safeFileName`.
2. **Design size limit (X5).** One limit for both hosts, and in bytes or characters?
3. **Where do limits live (X7, X8)?** Should the core own minimum part size, notch range and height caps (so loaded files obey them), and should clamps become warnings?
4. **Tile ids vs piece names (X2).** Decided in #122: pieces lettered A, B…, tiles `A.1`, `A.2`…
5. **Examples and user defaults (M3).** Should an example take the user's bed and finishes, or stay exactly as shipped?
6. **`on` propagation (E2).** Setting a divider `on` also sets `on` the dividers its ends meet; setting it `off` doesn't turn them back. Intended?
7. **Schema evolution (P3, P4).** Fields keep arriving inside v1 with load-time fill-ins, and `MIGRATIONS` is empty. When does a change bump `schemaVersion`?
8. **Strip height (S3).** Should a card show the tallest divider or the rim?
9. **Oversize Fix (S4).** Fix adds one divider at the first floor seam line; should it add one per line?
10. **Validation order (D11).** Should layout problems be reported even while a setting is invalid?
11. **Assembly map colours (C7).** More than 8 tiles repeat colours; should neighbours be kept apart like compartments?
12. **Rough drag frames (G14).** Is the no-finish preview a product rule or a performance detail?
13. **Naming (X1, X13).** Pick one name per concept for code, JSON and UI (seam modes, scoop, cell), and say which old names stay for compatibility.
14. **Broken designs on Home (V10).** Should a design that doesn't generate show a problem badge instead of `warnings: 0`? Decided in #130: yes, a red "!".
15. **Warning messages (X14).** Resolved (#131): dropped, not written into the export.

## Proposed ADR topics

One per area, for phase 3:

1. **Design model and validation**: what a design holds, built-in vs user defaults, which limits the core enforces and which it clamps (D, H1, G7, X7, X8).
2. **Compartment layout tree**: free-space positions, ratio vs mm, id allocation and stability, merge rules, compartment size (L1–L12).
3. **Dividers**: height resolution, notch defaults and overrides, seam modes and `on` propagation (H, N, E).
4. **Tile planning**: guillotine cuts, floor seams, ranking order, tile naming, warnings never block export (T1–T17).
5. **Geometry and finishes**: doubled seam walls, junctions, scoop and top-edge layering, mesh hygiene (G1–G13).
6. **Colour follows the piece**: palettes, joining rule, slot stability, tile colours only where tiles are shown (C1–C11).
7. **Bottom strip**: one card per piece, naming, how warnings map to cards and fixes (S1–S9).
8. **Plan and 3D presentation**: tiles as separate pieces, explode, edit only at Top, legend (V1–V10).
9. **Editor session**: apply-if-it-generates, snapshot undo, autosave timing (R1–R8).
10. **Home and onboarding**: new-design checks, examples, settings (M1–M7).
11. **Persistence and schema evolution**: v1 fill-ins vs migrations, forward-compatibility refusal (P1–P5).
12. **Export**: file set and naming, zip download, assembly map (X1e–X8e).
13. **Host bridge and plugin packaging**: one app, two hosts, the Python surface kept to storage, bridge versioning, plugin key `drawer_insert`, storage migration (B1–B16, K2–K4).
14. **Guide and routes**: in-app guide built from `docs/guide`, no link leaves the app, URL scheme (U1–U7).
15. **Versioning and release**: single version, changelog-driven releases, hub publishing (K1, K5, K6).
