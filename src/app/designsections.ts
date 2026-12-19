import type { Design } from "../core/index.js";
import { mm } from "./format.js";

export type SectionKey = "drawer" | "bed" | "clearance" | "walls" | "dividers" | "finish";

/** The Design tab's sections, in order, with their titles. */
export const SECTIONS: readonly [SectionKey, string][] = [
  ["drawer", "Drawer"],
  ["bed", "Printer bed"],
  ["clearance", "Clearance"],
  ["walls", "Walls"],
  ["dividers", "Dividers"],
  ["finish", "Finish"],
];

const FIELDS = {
  "drawer.w": "drawer",
  "drawer.d": "drawer",
  "drawer.h": "drawer",
  "bed.w": "bed",
  "bed.d": "bed",
  bedMargin: "bed",
  "clearance.x": "clearance",
  "clearance.y": "clearance",
  "clearance.z": "clearance",
  tileGap: "clearance",
  wall: "walls",
  floor: "walls",
  cornerRadius: "walls",
  defaultDividerHeight: "dividers",
  dividerDrop: "dividers",
  "defaultNotch.width": "dividers",
  "defaultNotch.depthRatio": "dividers",
  "defaultNotch.lip": "dividers",
  "junction.size": "dividers",
  scoop: "finish",
  "topEdge.size": "finish",
} as const satisfies Record<string, SectionKey>;

export type FieldKey = keyof typeof FIELDS;

export const sectionOf = (field: FieldKey): SectionKey => FIELDS[field];

/** The sections holding a field that `problems` name. */
export const badSections = (problems: string[]) => new Set([...fieldErrors(problems).keys()].map(sectionOf));

const isField = (k: string): k is FieldKey => k in FIELDS;

export function fieldErrors(problems: string[]): Map<FieldKey, string> {
  const out = new Map<FieldKey, string>();
  for (const p of problems) {
    const m = p.match(/^([\w.]+) (?:-?[\d.]+ mm )?(?:is )?(.+?)(?: \([^)]*\))?$/);
    if (!m) continue;
    const fields: FieldKey[] = m[1] === "clearance" ? ["clearance.x", "clearance.y", "clearance.z"] : isField(m[1]) ? [m[1]] : [];
    const rest = m[1] === "defaultNotch.depthRatio" ? m[2].replace(/less than 1$/, "less than 100 %") : m[2];
    const text = rest.charAt(0).toUpperCase() + rest.slice(1);
    for (const f of fields) if (!out.has(f)) out.set(f, text);
  }
  return out;
}

const n = (v: number) => (Number.isFinite(v) ? mm(v) : "–");
const join = (parts: (string | false)[]) => parts.filter(Boolean).join(" · ");

export function summary(key: SectionKey, d: Design): string {
  switch (key) {
    case "drawer":
      return `${n(d.drawer.w)} × ${n(d.drawer.d)} × ${n(d.drawer.h)}`;
    case "bed":
      return `${n(d.bed.w)} × ${n(d.bed.d)} · ${n(d.bedMargin)}`;
    case "clearance":
      return `${n(d.clearance.x)} · ${n(d.clearance.y)} · ${n(d.clearance.z)} · seam gap ${n(d.tileGap)}`;
    case "walls":
      return join([`${n(d.wall)} / ${n(d.floor)}`, d.seamWall === "half" && "half seams", `R${n(d.cornerRadius)}`]);
    case "dividers":
      return join([
        d.defaultDividerHeight == null ? "Full" : `H${n(d.defaultDividerHeight)}`,
        `${d.defaultNotch.shape === "u" ? "notch" : d.defaultNotch.shape} ${n(d.defaultNotch.width)}`,
        d.junction.style !== "none" && d.junction.style,
      ]);
    case "finish":
      return join([d.scoop > 0 && "Scoop", d.topEdge.style !== "none" && d.topEdge.style]).replace(/^./, (c) => c.toUpperCase()) || "Flat";
  }
}
