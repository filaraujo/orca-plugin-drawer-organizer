import {
  builtSegments,
  dividerHeight,
  fittedNotch,
  isRatio,
  notchRun,
  seamSpans,
  stretchSpan,
  stretchSpans,
  type ComputedLayout,
  type Design,
  type GeneratedDivider,
  type GenerateResult,
  type NotchOverride,
  type NotchSize,
  type WallSegment,
} from "../core/index.js";
import { mm } from "./format.js";
import { parseNum } from "./split.js";

/** A divider (or the stretch picked on it) has no notch although one is set: another divider meets it there. */
export function notchLeftOut(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): boolean {
  return !!v.notchesOff?.some((n) => (stretch ? n.on?.some((k) => stretch.includes(k)) : !n.on));
}

/**
 * Why a set notch is not cut, wholly or in part: no compartment on the stretch takes one (a divider from the other side
 * meets the seam inside each), or another divider meets the divider where one would go. `on` is the stored stretch
 * notch's segments.
 */
export function notchNote(v: Pick<GeneratedDivider, "id" | "seam" | "notchesOff">, segments: readonly WallSegment[], stretch?: readonly string[], on?: readonly string[]): string | undefined {
  const none = on ? !!stretchSpan(on, segments) && !stretchSpans(on, segments).length : !stretch && v.seam && segments.some((s) => s.dividerId === v.id) && !seamSpans(v.id, segments).length;
  if (none) return "Left out: a divider from the other side meets the seam inside every compartment here.";
  if (notchLeftOut(v, stretch)) return "Left out: another divider meets this one where the notch would go.";
  return undefined;
}

/**
 * A new notch on `v` (or on the `stretch` picked on it) in `at`, laid out as `laid`: Design's, narrowed to fit a run too
 * short for it. Fitted to the compartments as `result` builds them, which a seam leaves shorter than the layout's (#562);
 * to the layout's when `at` has no result of its own.
 */
export function addedNotch(
  at: Design,
  laid: Pick<ComputedLayout, "dividers" | "segments">,
  result: Pick<GenerateResult, "layout"> | undefined,
  v: Pick<GeneratedDivider, "id" | "seam">,
  stretch?: readonly string[],
): NotchOverride {
  const box = laid.dividers.find((x) => x.id === v.id);
  if (!box) return {};
  const segments = result ? builtSegments(laid.segments, result.layout.compartments) : laid.segments;
  const runs = stretch ? stretchSpans(stretch, segments).map((s) => [s.from, s.to]) : v.seam ? seamSpans(v.id, segments).map((s) => [s.from, s.to]) : [notchRun(box, segments)];
  if (!runs.length) return {};
  return fittedNotch(at, dividerHeight(at, box.height), Math.min(...runs.map(([from, to]) => to - from)));
}

/** The notch fields a divider can set for itself; the shape and lip follow Design. */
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
  if (field === "width" ? !(v > 0 && Number.isFinite(v)) : !isRatio(v)) return { error: field === "width" ? "A width above 0 mm." : "A depth between 0 and 100 %." };
  // The field shows Design's value to 0.1, so typing what it shows follows Design.
  const shown = (x: number) => mm(field === "width" ? x : x * 100);
  return { notch: shown(v) === shown(defaults[field]) ? rest : { ...rest, [field]: v } };
}
