import type { DesignSummary } from "./thumb.js";

export interface DesignStatus {
  badge: { kind: "warn" | "bad"; text: string } | null;
  label: string;
  sub: string;
  bad: boolean;
}

const FAILED = "Couldn't generate tiles";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function designStatus(s: Pick<DesignSummary, "tiles" | "warnings" | "failed">, size: string): DesignStatus {
  if (s.failed) return { badge: { kind: "bad", text: "!" }, label: FAILED, sub: FAILED, bad: true };
  const warnings = s.warnings ? plural(s.warnings, "warning") : "";
  const sub = [`${size} mm`, s.tiles !== null ? plural(s.tiles, "tile") : null].filter(Boolean).join(" · ");
  return { badge: warnings ? { kind: "warn", text: String(s.warnings) } : null, label: warnings, sub, bad: false };
}
