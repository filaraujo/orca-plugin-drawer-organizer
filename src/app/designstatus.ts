// What a Home design row says about a design's health (#130): an orange count
// badge for its warnings, a red "!" when it doesn't generate (failure wins when
// both apply), and the row's sub line.
import type { DesignSummary } from "./thumb.js";

export interface DesignStatus {
  /** The thumbnail badge, null when the design is fine. */
  badge: { kind: "warn" | "bad"; text: string } | null;
  /** The problems in words, for the badge's tooltip and the thumbnail's label ("" when none). */
  label: string;
  /** The row's sub line, and whether it reads as a failure. */
  sub: string;
  bad: boolean;
}

const FAILED = "Couldn't generate tiles";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** `size` is the drawer as the row shows it ("W × D × H"). */
export function designStatus(s: Pick<DesignSummary, "tiles" | "warnings" | "failed">, size: string): DesignStatus {
  const warnings = s.warnings ? plural(s.warnings, "warning") : "";
  if (s.failed) {
    const label = [FAILED, warnings].filter(Boolean).join(", ");
    return { badge: { kind: "bad", text: "!" }, label, sub: [FAILED, warnings].filter(Boolean).join(" · "), bad: true };
  }
  const sub = [`${size} mm`, s.tiles !== null ? plural(s.tiles, "tile") : null].filter(Boolean).join(" · ");
  return { badge: warnings ? { kind: "warn", text: String(s.warnings) } : null, label: warnings, sub, bad: false };
}
