// The Design tab's sections: what each one summarises when closed.
import type { Design } from "../core/index.js";
import { mm } from "./format.js";

export type SectionKey = "drawer" | "bed" | "clearance" | "walls" | "dividers" | "finish";

/** The boxes of the Design tab, named by their path in the design, and the section each sits in. */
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

const isField = (k: string): k is FieldKey => k in FIELDS;

/**
 * The design's problems on the boxes that hold them, one short line each (the
 * first problem of a box): the setting's name and value, a leading "is" and a
 * trailing aside dropped. Problems of a divider or the layout hold no box.
 */
export function fieldErrors(problems: string[]): Map<FieldKey, string> {
  const out = new Map<FieldKey, string>();
  for (const p of problems) {
    const m = p.match(/^([\w.]+) (?:-?[\d.]+ mm )?(?:is )?(.+?)(?: \([^)]*\))?$/);
    if (!m) continue;
    const fields: FieldKey[] = m[1] === "clearance" ? ["clearance.x", "clearance.y", "clearance.z"] : isField(m[1]) ? [m[1]] : [];
    // The notch depth is a ratio in the design, a percentage in its box.
    const rest = m[1] === "defaultNotch.depthRatio" ? m[2].replace(/less than 1$/, "less than 100 %") : m[2];
    const text = rest.charAt(0).toUpperCase() + rest.slice(1);
    for (const f of fields) if (!out.has(f)) out.set(f, text);
  }
  return out;
}

/** A value for a summary: a dash while its box is blank or not a number. */
const n = (v: number) => (Number.isFinite(v) ? mm(v) : "–");
const join = (parts: (string | false)[]) => parts.filter(Boolean).join(" · ");

/** A closed section's one-line summary; it lists only what's set. */
export function summary(key: SectionKey, d: Design): string {
  switch (key) {
    case "drawer":
      return `${n(d.drawer.w)} × ${n(d.drawer.d)} × ${n(d.drawer.h)}`;
    case "bed":
      return `${n(d.bed.w)} × ${n(d.bed.d)} · ${n(d.bedMargin)}`;
    case "clearance":
      return `${n(d.clearance.x)} · ${n(d.clearance.y)} · ${n(d.clearance.z)} · gap ${n(d.tileGap)}`;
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
