# Export: file set, zip download, assembly map

Status: accepted, records the code at 0.7.2. Rules: [inventory §12](../business-logic-inventory.md#12-export-and-assembly-map) (X1e–X8e), [X6](../business-logic-inventory.md#cross-cutting-inconsistencies). #129 fixed in 0.7.3.

## Context

The user needs one STL per **tile**, something to put the tiles back together, and optionally the design itself, from a browser page or an OrcaSlicer tab that can't write loose files.

## Decision

- Files: `<name>_<tileId>.stl` per picked tile (`<name>.stl` for a one-tile design), `<name>_map.svg` (never for one tile) and `<name>.json` (X1e, `src/app/exportfiles.ts`). Export starts with the map on and the design file off; the picked tiles are filtered to the tiles that still exist after each regenerate (X8e). The popover's title and count match the files written, and nothing picked disables Export (X3e).
- File names are composed (NFC), then keep letters and digits of any script, space and `_ - .`; others become `_`; empty becomes "drawer" (X2e). The zip download in `src/web/host.ts`, which serves both hosts (B4), accepts exactly that set, so a name like "Gewürze" exports as `Gewürze.zip` (#129).
- Export saves the design first, then downloads one zip named after the design (X4e); stored, UTF-8 names (X7e, `src/web/zip.ts`).
- **One zip** (`export` in `src/web/host.ts`). A many-tile export is a single download because browsers drop some downloads of a burst.
- **In-house zip writer** (`src/web/zip.ts`). Files are stored uncompressed with UTF-8 names, which every unzip tool reads, so export needs no dependency. `test/zip.test.ts` checks the zip with another reader too (Python's `zipfile`, when Python is available), not only our own.
- The **assembly map** is a top view at 2 px/mm, each tile in its tile colour with id, size and "printed rotated 90°" where turned (X6e).
- **Warnings** never block export ([ADR 0004](0004-tile-planning.md)). Warning messages are not written into the export (#131).

## Consequences

- `safeFileName` and the host's name check must change together; `test/webhost.test.ts` exports names made by `safeFileName` to hold them to one set (X6, fixed in #129).
- `fromTile` in `openExport` is dead since tile cards went (#117) (X5e).
