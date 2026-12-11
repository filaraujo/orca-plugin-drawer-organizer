// Every scenario (#170), by rung, simplest first.
import type { Scenario } from "./scenario.js";
import { splits } from "./splits.js";

export type { Expect, Rung, Scenario, Step } from "./scenario.js";

export const scenarios: readonly Scenario[] = [...splits];

/** A scenario by id; throws on an unknown id, so a story can't silently draw nothing. */
export function scenario(id: string): Scenario {
  const s = scenarios.find((x) => x.id === id);
  if (!s) throw new Error(`no scenario ${id}`);
  return s;
}
