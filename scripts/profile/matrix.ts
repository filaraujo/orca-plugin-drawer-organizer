// Times generate() over templates × finish settings. Await initGeometry() first.
import { TEMPLATES, type Template } from "../../src/app/templates.js";
import { generate, loadDesign, type Design } from "../../src/core/index.js";

const round = (size: number) => ({ style: "round" as const, size });

/**
 * Finish settings, each applied on top of a template. "junctions" is the
 * template with only its junction finishes: what the editor draws mid-drag.
 */
export const SETTINGS: { name: string; apply: (d: Design) => Design }[] = [
  { name: "none", apply: (d) => ({ ...d, junction: { ...d.junction, style: "none" }, scoop: 0, topEdge: { ...d.topEdge, style: "none" } }) },
  { name: "junctions", apply: (d) => ({ ...d, scoop: 0, topEdge: { ...d.topEdge, style: "none" } }) },
  { name: "scoop 2", apply: (d) => ({ ...d, scoop: 2, topEdge: { ...d.topEdge, style: "none" } }) },
  { name: "scoop 4", apply: (d) => ({ ...d, scoop: 4, topEdge: { ...d.topEdge, style: "none" } }) },
  // What picking Floor › Scoop gives by default.
  { name: "scoop 8", apply: (d) => ({ ...d, scoop: 8, topEdge: { ...d.topEdge, style: "none" } }) },
  { name: "top 0.8", apply: (d) => ({ ...d, scoop: 0, topEdge: round(0.8) }) },
  { name: "all", apply: (d) => ({ ...d, scoop: 4, topEdge: round(0.8) }) },
];

export interface Matrix {
  templates: string[];
  settings: string[];
  /** ms[template][setting]: the best of `runs` generate() calls. */
  ms: number[][];
}

export function profileMatrix({
  templates = TEMPLATES,
  settings = SETTINGS.map((s) => s.name),
  runs = 1,
}: { templates?: Template[]; settings?: string[]; runs?: number } = {}): Matrix {
  const chosen = settings.map((name) => {
    const s = SETTINGS.find((s) => s.name === name);
    if (!s) throw new Error(`unknown setting "${name}"`);
    return s;
  });
  const ms = templates.map((t) =>
    chosen.map((s) => {
      const design = s.apply(loadDesign(t.text));
      let best = Infinity;
      for (let i = 0; i < runs; i++) {
        const start = performance.now();
        generate(design);
        best = Math.min(best, performance.now() - start);
      }
      return best;
    }),
  );
  return { templates: templates.map((t) => t.name), settings, ms };
}
