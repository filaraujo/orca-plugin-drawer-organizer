import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// release-please writes `## [X.Y.Z](compare-url) (date)` and `* entry ([#N](url)) ([sha](url))`.
// CHANGELOG.md keeps `## X.Y.Z` and `- entry (#issue)`: the PR title as written, without the
// PR number GitHub appends on merge. Only lines still in release-please's form change, so a
// second run leaves the file as it is.
export function houseStyle(changelog) {
  return changelog
    .split("\n")
    .map((line) => {
      const heading = line.match(/^###? \[?(\d+\.\d+\.\d+)\]?(?:\([^)]*\))?(?: \(\d{4}-\d{2}-\d{2}\))?$/);
      if (heading && line !== `## ${heading[1]}`) return `## ${heading[1]}`;
      if (!line.startsWith("* ")) return line;
      let entry = line.slice(2);
      const commit = / \(\[[0-9a-f]{7,40}\]\([^)]*\)\)$/;
      const fromCommit = commit.test(entry);
      entry = entry.replace(commit, "").replace(/\[#(\d+)\]\([^)]*\)/g, "#$1");
      // A commit's last (#N) is the PR number; a BREAKING CHANGE note has none.
      if (fromCommit) entry = entry.replace(/ \(#\d+\)$/, "");
      return `- ${entry.replace(/&lt;/g, "<").replace(/&gt;/g, ">")}`;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = join(dirname(fileURLToPath(import.meta.url)), "..", "CHANGELOG.md");
  writeFileSync(file, houseStyle(readFileSync(file, "utf8")));
}
