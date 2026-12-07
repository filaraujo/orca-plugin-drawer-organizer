# Export: file set, zip download, assembly map

Status: accepted, records the code at 0.7.2. Rules: [inventory §12](../business-logic-inventory.md#12-export-and-assembly-map) (X1e–X8e), [X6](../business-logic-inventory.md#cross-cutting-inconsistencies). Known bug: #129.

## Context

The user needs one STL per **tile**, something to put the tiles back together, and optionally the design itself, from a browser page or an OrcaSlicer tab that can't write loose files.

## Decision

- Files: `<name>_<tileId>.stl` per picked tile (`<name>.stl` for a one-tile design), `<name>_map.svg` (never for one tile) and `<name>.json` (X1e, `src/app/exportfiles.ts`). Export starts with the map on and the design file off; the picked tiles are filtered to the tiles that still exist after each regenerate (X8e). The popover's title and count match the files written, and nothing picked disables Export (X3e).
- File names keep letters, digits, space and `_ - .`; others become `_`; empty becomes "drawer" (X2e).
- Export saves the design first, then downloads one zip named after the design (X4e); stored, UTF-8 names (X7e, `src/web/zip.ts`).
- The **assembly map** is a top view at 2 px/mm, each tile in its tile colour with id, size and "printed rotated 90°" where turned (X6e).
- **Warnings** never block export ([ADR 0004](0004-tile-planning.md)). Warning messages are not written into the export (#131).

## Consequences

- Known bug #129: `safeFileName` keeps any Unicode letter, but the zip download in `src/web/host.ts` (used by both hosts, B4) accepts only ASCII `\w` names, so a design named e.g. "Gewürze" fails to export (X6). Not fixed here.
- `fromTile` in `openExport` is dead since tile cards went (#117) (X5e).
