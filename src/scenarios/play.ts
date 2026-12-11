// What the Splits stories' `play` functions do (#249): tap the live plan as a
// person would, and check it against a scenario step, in the browser, with
// Storybook's `expect`. `npm run test:stories` runs them headless.
import { expect, userEvent } from "storybook/test";
import { generate, type Axis, type Compartment, type Design, type GenerateResult } from "../core/index.js";
import { pieceColors } from "../app/cellcolors.js";
import { splitBy, splitSelection } from "../app/planactions.js";
import type { SplitSpec } from "../app/split.js";
import { printedPieces, tileNames } from "../app/tilebar.js";
import { liveOf } from "./live.js";
import type { Step } from "./scenario.js";

/** Tap compartment `id` on the live plan. */
export async function tapCell(root: HTMLElement, id: string) {
  const hit = root.querySelector(`.sc-live rect[data-cell="${id}"]`);
  if (!hit) throw new Error(`no compartment ${id} on the plan`);
  await userEvent.click(hit);
  await expect(liveOf(root).selection).toEqual({ kind: "cell", id });
}

/** Press the action bar's button named `label` ("Split into columns"). */
export async function press(root: HTMLElement, label: string) {
  const bar = root.querySelector<HTMLElement>(".sc-live .abar");
  const button = bar && !bar.hidden ? [...bar.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === label) : undefined;
  if (!button) throw new Error(`no ${label} in the action bar`);
  await expect(button).toBeEnabled();
  await userEvent.click(button);
}

/** The live plan's scale, px per mm. */
export const liveScale = (root: HTMLElement) => liveOf(root).k;

/** Drag divider `id` on the live plan `px` screen px right (`x`) or back (`y`), as a mouse would. */
export async function dragWall(root: HTMLElement, id: string, px: number) {
  const hit = root.querySelector<SVGLineElement>(`.sc-live line.dv-hit[data-div="${id}"]`);
  if (!hit) throw new Error(`no divider ${id} on the plan`);
  const svg = hit.ownerSVGElement!;
  const box = hit.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const across = hit.classList.contains("x");
  const at = (t: number) => ({ clientX: across ? x + t : x, clientY: across ? y : y - t, pointerId: 1, button: 0, bubbles: true, isPrimary: true });
  hit.dispatchEvent(new PointerEvent("pointerdown", at(0)));
  for (const t of [px / 4, px / 2, px]) {
    svg.dispatchEvent(new PointerEvent("pointermove", at(t)));
    await new Promise(requestAnimationFrame);
  }
  svg.dispatchEvent(new PointerEvent("pointerup", at(px)));
  svg.dispatchEvent(new MouseEvent("click", { ...at(px) }));
}

/**
 * Split the compartment selected across `axis` as the inspector's Split does (`splitBy`, then its
 * new divider selected): the plan stories have no inspector, and the bar splits only in two (#249).
 */
export async function splitSelected(root: HTMLElement, axis: Axis, spec: SplitSpec) {
  const live = liveOf(root);
  const sel = live.selection;
  if (sel?.kind !== "cell") throw new Error("no compartment selected");
  const before = live.result;
  await expect(live.edit(splitBy(live.design, sel.id, axis, spec).next(), (after) => splitSelection(before, after)), `split ${sel.id}`).toBe(true);
}

/** Compartment `id`'s inner width (`x`) or depth (`y`) on the live plan, mm, as its size label reads it. */
export function sizeOf(root: HTMLElement, id: string, axis: Axis): number {
  const c = liveOf(root).result.layout.compartments.find((x) => x.id === id);
  if (!c) throw new Error(`no compartment ${id}`);
  return axis === "x" ? c.w : c.d;
}

/** Compartments `ids` on the live plan are `mm` wide (`x`) or deep (`y`); without `mm`, all the same. */
export async function sized(root: HTMLElement, axis: Axis, ids: string[], mm?: number) {
  const want = mm ?? sizeOf(root, ids[0], axis);
  for (const id of ids) await expect(sizeOf(root, id, axis), `${id} ${axis === "x" ? "width" : "depth"}`).toBeCloseTo(want, 3);
}

/** Compartments by id, their inner boxes to 0.01 mm. */
const boxes = (cs: Compartment[]) =>
  Object.fromEntries(cs.map((c) => [c.id, [c.x, c.y, c.w, c.d].map((v) => Math.round(v * 100) / 100)]));

/**
 * The live plan is at `step`: its compartments where the step's are (the same ids and boxes, however
 * the layout got there), and what the step's `expect` says: printed pieces, tile names, colours.
 */
export async function atStep(root: HTMLElement, step: Step) {
  const { design, result } = liveOf(root);
  await expect(boxes(result.layout.compartments), `compartments at "${step.label}"`).toEqual(boxes(generate(step.design).layout.compartments));
  const want = step.expect;
  if (!want) return;
  if (want.pieces !== undefined) await expect(printedPieces(design, result), "printed pieces").toHaveLength(want.pieces);
  if (want.tiles) await expect([...tileNames(design, result).values()], "tile names").toEqual(want.tiles);
  const tints = tintOf(design, result);
  for (const group of want.sameColour ?? []) await expect(new Set(group.map(tints)).size, `same colour: ${group}`).toBe(1);
  for (const group of want.distinctColour ?? []) await expect(new Set(group.map(tints)).size, `distinct colours: ${group}`).toBe(group.length);
}

const tintOf = (d: Design, r: GenerateResult) => {
  const colors = pieceColors(d, r);
  return (id: string) => {
    const c = colors.get(id);
    if (!c) throw new Error(`no compartment ${id}`);
    return c.tint;
  };
};
