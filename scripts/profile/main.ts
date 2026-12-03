// `npm run profile [-- --runs N] [-- --phases [setting]]`: ms per template × setting,
// and with --phases where each template's time goes under one setting ("all" unless named).
import { TEMPLATES } from "../../src/app/templates.js";
import { generate, initGeometry, loadDesign, type Phase } from "../../src/core/index.js";
import { SETTINGS, profileMatrix } from "./matrix.js";

const args = process.argv.slice(2);
const runsAt = args.indexOf("--runs");
const runs = runsAt >= 0 ? Number(args[runsAt + 1]) : 1;
if (!(runs >= 1)) throw new Error("--runs takes a count of 1 or more");
// Checked before the matrix runs, so a mistyped name fails at once.
const phasesAt = args.indexOf("--phases");
const named = args[phasesAt + 1];
const phasesName = phasesAt < 0 ? null : named && !named.startsWith("--") ? named : "all";
const phasesSetting = phasesName === null ? null : SETTINGS.find((s) => s.name === phasesName);
if (phasesSetting === undefined) throw new Error(`unknown setting "${phasesName}"; one of: ${SETTINGS.map((s) => s.name).join(", ")}`);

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

if (phasesSetting) {
  const setting = phasesSetting;
  const phases: Phase[] = ["walls", "junctions", "union", "scoopLayers", "scoopUnion", "scoopCarve", "clip", "topEdge", "stl"];
  const rows = TEMPLATES.map((t) => {
    const sums = new Map<Phase, number>();
    const { tiles } = generate(setting.apply(loadDesign(t.text)), {
      onPhase: (phase, v) => sums.set(phase, (sums.get(phase) ?? 0) + v),
    });
    return [t.name, String(tiles.length), ...phases.map((p) => ms(sums.get(p) ?? 0))];
  });
  console.log(`\nphases under "${setting.name}", ms (clip, topEdge and stl summed over tiles)\n`);
  table(["template", "tiles", ...phases], rows);
}
