# Settings

Every design has its own copy of these settings, in the editor's **Design** tab. **Settings** on Home holds the defaults that designs you create from **New design** start with. **Copy from a design…** takes them from a design you like, and **Reset** goes back to the built-in values below. Examples keep their own settings and a 256 × 256 bed.

All sizes are in millimetres.

The 3D pictures are the plugin's own output for a small two-compartment tray. Only the setting named changes.

## Drawer

| Setting | Default | |
|---|---|---|
| Drawer width, depth, height | — | The **inside** of the drawer. See [measuring](first-insert.md#1-measure-the-drawer). |

## Fit and clearance

![Front section: clearance, wall, floor, divider drop and height](img/diagram-fit.svg)

| Setting | Default | What it does |
|---|---|---|
| Clearance X | 1 | Gap between the insert and the drawer on the left and on the right. |
| Clearance Y | 1.5 | Gap at the front and at the back. |
| Clearance top | 2 | How far below the drawer's top the insert stops. |
| Gap between tiles | 0.2 | Room left between two tiles at a seam, so they drop in side by side. |

The insert is the drawer minus the clearance: a 380 × 300 × 60 drawer with the defaults gives a 378 × 297 × 58 insert. If the insert is tight, raise the clearance; if it slides around, lower it.

## Printer bed

![Bed margin and the gap between tiles](img/diagram-bed.svg)

| Setting | Default | What it does |
|---|---|---|
| Size (bed width × depth) | 256 × 256 | Your printer's bed. The insert is cut into tiles that fit it. |
| Margin | 5 | Kept free on every bed edge for brim, skirt and purge lines. A 256 mm bed with 5 mm margin takes tiles up to 246 mm. |

A tile fits if it fits either way round: the plugin turns it 90° on the bed when that's what it takes.

## Walls

| Setting | Default | What it does |
|---|---|---|
| Thickness: Wall | 1.6 | Thickness of the outer walls and of every divider. |
| Thickness: Floor | 1.2 | Floor thickness. Six layers at 0.2 mm. |
| Corner radius | 3 | Rounds the insert's four outer corners, to follow a drawer's rounded corners. |

| Corner radius 0 | Corner radius 10 |
|---|---|
| ![Square corners](img/corner-a.png) | ![Rounded corners](img/corner-b.png) |

## Dividers

| Setting | Default | What it does |
|---|---|---|
| Height | Full | For every divider that has no height of its own. **Full**: the dividers stop *Drop* below the walls' top. **Custom**: one height (H) for all, measured from the tray bottom. |
| Drop (below rim) | 5 | With **Full**, how far below the walls' top the dividers stop. Lower dividers make it easier to reach in. |
| Finger notch: W | 25 | Width of a finger notch. |
| Finger notch: D | 50 % | How far down a notch cuts, as a share of the divider's height. |
| Junctions | Round, 2 | The vertical inside corner where a divider meets a wall or another divider: None, Chamfer or Round, and its size. |

A divider's own panel overrides the height and turns its finger notch on or off.

| One divider at Full height | The same divider with a custom 20 mm height |
|---|---|
| ![Divider at auto height](img/divider-height-a.png) | ![Divider at 20 mm](img/divider-height-b.png) |

![A divider seen from the side: notch width and depth](img/diagram-notch.svg)

| No notch | Finger notch on |
|---|---|
| ![Divider without a notch](img/notch-a.png) | ![Divider with a finger notch](img/notch-b.png) |

| Junctions: None | Chamfer | Round |
|---|---|---|
| ![Square inside corners](img/junction-none.png) | ![Chamfered inside corners](img/junction-chamfer.png) | ![Rounded inside corners](img/junction-round.png) |

The junction pictures use 4 mm so the difference shows. The default 2 mm is subtler. Round junctions are easier to wipe clean.

## Finish

| Setting | Default | What it does |
|---|---|---|
| Floor fillet | None | **Scoop**: a cove where the floor meets the walls and dividers, so small things slide up and out, with its radius (R) in mm. In the editor's Design tab this is **Floor**, with **Scoop radius**. |
| Top edge | Flat | **Chamfer** or **Round** the top edges of the walls and dividers, with its size (0.6 by default). At most half the wall. |

| None | Scoop, R 10 mm |
|---|---|
| ![Flat floor](img/scoop-a.png) | ![Floor with a scoop](img/scoop-b.png) |

| Top edge: Flat | Chamfer | Round |
|---|---|---|
| ![Square top edges](img/edge-none.png) | ![Chamfered top edges](img/edge-chamfer.png) | ![Rounded top edges](img/edge-round.png) |

The top edge pictures use a 3 mm wall and a 1.4 mm finish so the difference shows.

Scoops and top edges are built in small steps: about one print layer (0.2 mm) each, but at least 4 and at most 40 steps. So the default 0.6 mm top edge has 4 steps of 0.15 mm, and a scoop over 8 mm takes steps over 0.2 mm.

## Per divider

Select a divider on the plan to set, for that divider only:

- **Position**: from the left or from the front, in mm or %.
- **Height**: back to the default, or a custom height.
- **Finger notch**: on or off, with its own width and depth.
- **Tile seam**: whether the tiles may be cut along this divider. See [How it works](how-it-works.md#where-the-tiles-are-cut).
  - **Auto**: the plugin decides.
  - **Split**: always cut here.
  - **Joined**: never cut here.
