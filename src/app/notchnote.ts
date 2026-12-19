import type { GeneratedDivider } from "../core/index.js";

/** A divider (or the stretch picked on it) has no notch although one is set: another divider meets it there. */
export function notchLeftOut(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): boolean {
  return !!v.notchesOff?.some((n) => (stretch ? n.on?.some((k) => stretch.includes(k)) : !n.on));
}
