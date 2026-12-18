import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export function releaseNotes(changelog, version) {
  const lines = changelog.split("\n");
  // `## X.Y.Z` up to 0.39.1; release-please writes `## [X.Y.Z](compare-url) (date)`.
  const heading = (l) => l === `## ${version}` || l.startsWith(`## [${version}](`) || l.startsWith(`## ${version} (`);
  const start = lines.findIndex((l) => heading(l.trim()));
  if (start < 0) throw new Error(`CHANGELOG.md has no "## ${version}" section`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim() + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  process.stdout.write(releaseNotes(readFileSync(join(root, "CHANGELOG.md"), "utf8"), process.argv[2]));
}
