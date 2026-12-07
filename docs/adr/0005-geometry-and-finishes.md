# Geometry and finishes

Status: accepted, records the code at 0.7.2. Rules: [inventory §5](../business-logic-inventory.md#5-geometry-and-finishes) (G1–G14), T10.

## Context

Every **tile** is exported as an STL that must slice cleanly, with any mix of seams, notches, **junctions**, **scoop** and **top edge**. The geometry is built with CSG (manifold) inside the app, on every edit.

## Decision

- The **tray** is a rounded box minus a pocket (G1). Dividers stand on the tray bottom, a wall thick, centred on their line (G2); their ends run half a wall into straight outer walls and are trimmed to the outline in rounded corners (G3).
- A stepped divider is built from its pieces (segments and jogs) and starts halfway into the floor, as every divider does; its notch sits on the wall as built, and a notched compartment gets a junction in every inside corner of its floor ([ADR 0016](0016-wall-segments.md), #149).
- At a tile seam the divider becomes two full walls, one per tile ([ADR 0004](0004-tile-planning.md), T10), and junctions move with the doubled wall's face (G6).
- **Junction** finishes go on every inside corner where a divider meets a wall or divider, as tall as the lower face (G4, G5). Their size is clamped to 0.45 × the compartment's shorter side, silently (G7).
- The **scoop** is built in ~0.2 mm layers (4–40), layers within 0.1 mm sharing one hollow (G8), and must stay below the rim and every divider top (G9).
- The **top edge** loses a chamfer or round band only on edges facing open air, per tile so seam ends are finished too (G10).
- STLs are binary little-endian; triangles that weld at float32 are dropped (G11). Every tile mesh must be manifold (G12).
- While a divider is dragged, frames are built rough (no scoop, flat top) and the full build follows on release (G14). Phase timing is opt-in and never changes output (G13).

## Consequences

- Layered scoops trade a little stair-stepping for speed; the layer merging exists for performance (`perf(generator)` history).
- The junction clamp is silent: no problem or warning says a junction came out smaller than set. The divider-height cap at the rim is the other silent clamp (H1, X8, [ADR 0001](0001-design-model-and-validation.md), [ADR 0003](0003-dividers-height-notch-seam-mode.md)).
- Open: whether the rough drag preview is a product rule or a performance detail ([open question 12](../business-logic-inventory.md#open-questions)).
