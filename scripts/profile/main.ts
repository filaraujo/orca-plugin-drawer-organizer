// `npm run profile [-- --runs N] [-- --phases]`: ms per template × setting,
// and with --phases where each template's time goes under "all".
import { TEMPLATES } from "../../src/app/templates.js";
import { generate, initGeometry, loadDesign, type Phase } from "../../src/core/index.js";
import { SETTINGS, profileMatrix } from "./matrix.js";

const args = process.argv.slice(2);
const runsAt = args.indexOf("--runs");
const runs = runsAt >= 0 ? Number(args[runsAt + 1]) : 1;
if (!(runs >= 1)) throw new Error("--runs takes a count of 1 or more");

const table = (head: string[], rows: string[][]) => {
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => (i ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join("  ");
  console.log([line(head), widths.map((w) => "-".repeat(w)).join("  "), ...rows.map(line)].join("\n"));
};
const ms = (v: number) => v.toFixed(0);

await initGeometry();
// The first call pays for warm-up; keep it out of the table.
generate(loadDesign(TEMPLATES[0].text));

const m = profileMatrix({ runs });
console.log(`generate() ms, best of ${runs}\n`);
table(["template", ...m.settings], m.templates.map((name, i) => [name, ...m.ms[i].map(ms)]));

if (args.includes("--phases")) {
  const all = SETTINGS.find((s) => s.name === "all")!;
  const phases: Phase[] = ["walls", "junctions", "union", "scoop", "clip", "topEdge", "stl"];
  const rows = TEMPLATES.map((t) => {
    const sums = new Map<Phase, number>();
    const { tiles } = generate(all.apply(loadDesign(t.text)), {
      onPhase: (phase, v) => sums.set(phase, (sums.get(phase) ?? 0) + v),
    });
    return [t.name, String(tiles.length), ...phases.map((p) => ms(sums.get(p) ?? 0))];
  });
  console.log(`\nphases under "all", ms (clip, topEdge and stl summed over tiles)\n`);
  table(["template", "tiles", ...phases], rows);
}
