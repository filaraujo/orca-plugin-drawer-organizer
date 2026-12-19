import type { GeneratedDivider } from "../core/index.js";
import { h } from "./dom.js";

/** A divider (or the stretch picked on it) has no notch although one is set: another divider meets it there. */
export function notchLeftOut(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): boolean {
  return !!v.notchesOff?.some((n) => (stretch ? n.on?.some((k) => stretch.includes(k)) : !n.on));
}

/** The note for `notchLeftOut`, as DOM, for the scenarios' selection panel (`src/scenarios`). */
export function notchOffNote(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): HTMLElement | null {
  return notchLeftOut(v, stretch) ? h("p", { class: "why" }, "Left out: another divider meets this one where the notch would go.") : null;
}
