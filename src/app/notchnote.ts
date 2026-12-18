import type { GeneratedDivider } from "../core/index.js";
import { h } from "./dom.js";

/** Why a divider (or the stretch picked on it) has no notch although one is set: another divider meets it there. */
export function notchOffNote(v: Pick<GeneratedDivider, "notchesOff">, stretch?: readonly string[]): HTMLElement | null {
  const off = v.notchesOff?.some((n) => (stretch ? n.on?.some((k) => stretch.includes(k)) : !n.on));
  return off ? h("p", { class: "why" }, "Left out: another divider meets this one where the notch would go.") : null;
}
