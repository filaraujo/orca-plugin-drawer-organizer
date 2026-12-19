import { isRatio, type GeneratedDivider, type NotchOverride, type NotchSize } from "../core/index.js";
import { parseNum } from "./split.js";

/** A divider (or the stretch picked on it) has no notch although one is set: another divider meets it there. */
export function notchLeftOut(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): boolean {
  return !!v.notchesOff?.some((n) => (stretch ? n.on?.some((k) => stretch.includes(k)) : !n.on));
}

/** The notch fields a divider can set for itself; the shape and lip always follow Design. */
export type NotchField = "width" | "depthRatio";

/**
 * A divider's notch with `field` typed as `raw` (mm for the width, % for the depth). An empty field, or the design's own
 * value, drops that field so it follows Design again.
 */
export function typedNotch(over: NotchOverride, defaults: NotchSize, field: NotchField, raw: string): { notch: NotchOverride } | { error: string } {
  const { [field]: _old, ...rest } = over;
  if (raw.trim() === "") return { notch: rest };
  const n = parseNum(raw);
  const v = field === "width" ? n : n / 100;
  if (field === "width" ? !(v > 0) : !isRatio(v)) return { error: field === "width" ? "A width above 0 mm." : "A depth between 0 and 100 %." };
  return { notch: Math.abs(v - defaults[field]) < 1e-9 ? rest : { ...rest, [field]: v } };
}
