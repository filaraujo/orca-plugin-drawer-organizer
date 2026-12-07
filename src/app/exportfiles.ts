// What an export writes: tile STLs (all or some), the assembly map, the design JSON.

export interface ExportFile {
  name: string;
  data: Uint8Array;
}

/** A design name as a file name: only letters, digits (any script), space, _ - . (the host accepts no others).
 * Composed first, so a decomposed "ü" (u + combining mark) stays one letter. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFC").replace(/[^\p{L}\p{N}_\-. ]/gu, "_").replace(/^[ .]+|[ .]+$/g, "");
  return cleaned || "drawer";
}

export function exportFiles(opts: {
  name: string;
  tiles: { id: string; stl: Uint8Array }[];
  /** Tile ids to export. */
  selected: string[];
  /** Assembly map SVG, or null to leave it out (never written for a single tile). */
  map: string | null;
  /** Design JSON, or null to leave it out. */
  json: string | null;
}): ExportFile[] {
  const base = safeFileName(opts.name);
  const single = opts.tiles.length === 1;
  const text = (s: string) => new TextEncoder().encode(s);
  const files: ExportFile[] = opts.tiles
    .filter((t) => opts.selected.includes(t.id))
    .map((t) => ({ name: single ? `${base}.stl` : `${base}_${t.id}.stl`, data: t.stl }));
  if (opts.map !== null && !single) files.push({ name: `${base}_map.svg`, data: text(opts.map) });
  if (opts.json !== null) files.push({ name: `${base}.json`, data: text(opts.json) });
  return files;
}
