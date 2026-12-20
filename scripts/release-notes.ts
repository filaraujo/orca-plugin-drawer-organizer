import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export function releaseNotes(changelog: string, version: string): string {
  const lines = changelog.split("\n");
  // release-please writes `## [X.Y.Z](compare-url) (date)`, or `## X.Y.Z (date)` with no earlier tag to compare.
  const heading = (l: string) => l.startsWith(`## [${version}](`) || l.startsWith(`## ${version} (`);
  const start = lines.findIndex((l) => heading(l.trim()));
  if (start < 0) throw new Error(`CHANGELOG.md has no "## [${version}]" section`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith("## "));
  return lines.slice(start + 1, end < 0 ? undefined : end).join("\n").trim() + "\n";
}

// The plugin hub shows a changelog as plain text: headings lose their #s, bold,
// code and links their marks; list dashes stay.
export function plainText(markdown: string): string {
  const text = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^#{1,6}[ \t]+(.*?)[ \t#]*$/gm, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return text && text + "\n";
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--plain") {
    process.stdout.write(plainText(readFileSync(0, "utf8")));
  } else {
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    process.stdout.write(releaseNotes(readFileSync(join(root, "CHANGELOG.md"), "utf8"), process.argv[2]));
  }
}
