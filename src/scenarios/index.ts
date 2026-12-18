import type { Scenario } from "./scenario.js";
import { examples } from "./examples.js";
import { hard } from "./hard.js";
import { merges } from "./merges.js";
import { notches } from "./notches.js";
import { older } from "./older.js";
import { pieces } from "./pieces.js";
import { seams } from "./seams.js";
import { size } from "./size.js";
import { splits } from "./splits.js";

export type { Expect, Rung, Scenario, Step } from "./scenario.js";

let built: readonly Scenario[] | undefined;

export const scenarios = (): readonly Scenario[] => (built ??= [...splits(), ...merges(), ...seams(), ...pieces(), ...older(), ...hard(), ...examples(), ...size(), ...notches()]);

export function scenario(id: string): Scenario {
  const s = scenarios().find((x) => x.id === id);
  if (!s) throw new Error(`no scenario ${id}`);
  return s;
}
