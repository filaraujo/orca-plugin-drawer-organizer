export interface ExportFile {
  name: string;
  data: Uint8Array;
}

export const FILE_NAME_CHARS = "\\p{L}\\p{N}_\\-. ";
const UNSAFE_CHARS = new RegExp(`[^${FILE_NAME_CHARS}]`, "gu");

export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFC").replace(UNSAFE_CHARS, "_").replace(/^[ .]+|[ .]+$/g, "");
  return cleaned || "drawer";
}

export function exportFiles(opts: {
  name: string;
  tiles: { id: string; stl: Uint8Array }[];
  selected: string[];
  map: string | null;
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
