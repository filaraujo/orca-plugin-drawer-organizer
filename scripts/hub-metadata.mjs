// Prints the Orca Cloud release metadata for one version as JSON: the version,
// its CHANGELOG.md section (Orca Cloud keeps 4,000 bytes) and the listing
// description from docs/hub-description.md (100 to 10,000 characters).
// Usage: node scripts/hub-metadata.mjs 0.4.0
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { releaseNotes } from "./release-notes.mjs";

export const DESCRIPTION_PATH = "docs/hub-description.md";

/** Cuts text to at most `max` UTF-8 bytes, on a character boundary. */
export function utf8Prefix(text, max) {
  const bytes = new TextEncoder().encode(text);
  if (bytes.length <= max) return text;
  return new TextDecoder().decode(bytes.subarray(0, max)).replace(/�$/, "").trimEnd();
}

/** The metadata Orca Cloud takes with a release; throws on a description it would refuse. */
export function hubMetadata(changelog, description, version) {
  const text = description.trim();
  if (text.length < 100 || text.length > 10_000) throw new Error(`${DESCRIPTION_PATH} must be 100 to 10,000 characters (is ${text.length})`);
  return {
    version,
    changelog: utf8Prefix(releaseNotes(changelog, version).trim(), 4000),
    description: text,
    description_path: DESCRIPTION_PATH,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const read = (p) => readFileSync(join(root, p), "utf8");
  process.stdout.write(JSON.stringify(hubMetadata(read("CHANGELOG.md"), read(DESCRIPTION_PATH), process.argv[2])) + "\n");
}
