// What the interactive rungs' stories' `play` functions do (#249, #251, #257, #260, #264): tap the
// live plan as a person would, and check it against a scenario step, in the
// browser, with Storybook's `expect`. `npm run test:stories` runs them headless.
import { expect, userEvent } from "storybook/test";
import { enableSeam, generate, setNotch, setSeam, type Axis, type Compartment, type Design, type SeamMode } from "../core/index.js";
import { splitBy, splitSelection } from "../app/planactions.js";
import type { SplitSpec } from "../app/split.js";
import { stepChecks } from "./check.js";
import { liveOf } from "./live.js";
import type { Step } from "./scenario.js";

/** Tap compartment `id` on the live plan. */
export async function tapCell(root: HTMLElement, id: string) {
  const hit = root.querySelector(`.sc-live rect[data-cell="${id}"]`);
  if (!hit) throw new Error(`no compartment ${id} on the plan`);
  await userEvent.click(hit);
  await expect(liveOf(root).selection).toEqual({ kind: "cell", id });
}

/** The action bar's button named `label` ("Split into columns"). */
function barButton(root: HTMLElement, label: string): HTMLButtonElement {
  const bar = root.querySelector<HTMLElement>(".sc-live .abar");
  const button = bar && !bar.hidden ? [...bar.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === label) : undefined;
  if (!button) throw new Error(`no ${label} in the action bar`);
  return button;
}

/** Press the action bar's button named `label` ("Split into columns"). */
export async function press(root: HTMLElement, label: string) {
  const button = barButton(root, label);
  await expect(button).toBeEnabled();
  await userEvent.click(button);
}

/** The action bar offers `label` but can't run it: its button is there, disabled, saying why, and a click on it changes nothing. */
export async function refused(root: HTMLElement, label: string, why: string) {
  const button = barButton(root, label);
  await expect(button).toBeDisabled();
  await expect(button.title).toBe(`${label} · ${why}`);
  const { design, selection } = liveOf(root);
  button.click();
  await expect(liveOf(root).design, `${label} refused`).toBe(design);
  await expect(liveOf(root).selection).toEqual(selection);
}

/** The live plan's scale, px per mm. */
export const liveScale = (root: HTMLElement) => liveOf(root).k;

/** Press hit line `hit` at its middle, move `px` screen px right (`x`) or back (`y`) and let go, as a mouse would: a tap when `px` is 0. */
async function pressLine(hit: SVGLineElement, px: number) {
  const svg = hit.ownerSVGElement!;
  const box = hit.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  // A seam's line has no axis class: it runs the way its box is long.
  const across = hit.classList.contains("seam-hit") ? box.height > box.width : hit.classList.contains("x");
  const at = (t: number) => ({ clientX: across ? x + t : x, clientY: across ? y : y - t, pointerId: 1, button: 0, bubbles: true, isPrimary: true });
  hit.dispatchEvent(new PointerEvent("pointerdown", at(0)));
  for (const t of px ? [px / 4, px / 2, px] : []) {
    svg.dispatchEvent(new PointerEvent("pointermove", at(t)));
    await new Promise(requestAnimationFrame);
  }
  svg.dispatchEvent(new PointerEvent("pointerup", at(px)));
  hit.dispatchEvent(new MouseEvent("click", { ...at(px) }));
}

/**
 * Divider `id`'s hit line on the live plan: its wall's, or (`seam`) its seam's line where a tap selects
 * it (#224), all of it or (`stretch`, its segments' keys) only that stretch of it (#259).
 */
function hitLine(root: HTMLElement, id: string, seam = false, stretch?: readonly string[]): SVGLineElement {
  const tap = stretch ? `[data-stretch="${stretch.join(" ")}"]` : ":not([data-stretch])";
  const hit = root.querySelector<SVGLineElement>(`.sc-live line.dv-hit${seam ? `.seam-hit.tap${tap}` : ":not(.seam-hit)"}[data-div="${id}"]`);
  if (!hit) throw new Error(`no ${seam ? `tappable seam${stretch ? ` stretch ${stretch.join(" ")}` : ""}` : "divider"} ${id} on the plan`);
  return hit;
}

/** Drag divider `id` on the live plan `px` screen px right (`x`) or back (`y`), as a mouse would. */
export const dragWall = (root: HTMLElement, id: string, px: number) => pressLine(hitLine(root, id), px);

/** Tap wall `id` on the live plan, at its middle: it is selected, the whole wall (#180). */
export async function tapWall(root: HTMLElement, id: string) {
  await pressLine(hitLine(root, id), 0);
  await expect(liveOf(root).selection).toEqual({ kind: "divider", id });
}

/** Tap the seam on divider `id` (#224), on its line: it is selected, all of it or (`stretch`) that stretch of it (#259). */
export async function tapSeam(root: HTMLElement, id: string, stretch?: readonly string[]) {
  await pressLine(hitLine(root, id, true, stretch), 0);
  await expect(liveOf(root).selection).toEqual(stretch ? { kind: "divider", id, stretch } : { kind: "divider", id });
}

/** A printed piece's side by name: left / right across x, front / back across y, in the order the plan's grips come. */
const PIECE_SIDES = ["left", "right", "front", "back"] as const;

/**
 * Push the `side` wall of the selected compartment's printed piece `mm` right or back (− pulls it
 * left or front), as a person would (#214): drag its piece's wall grip.
 */
export async function pushWall(root: HTMLElement, side: (typeof PIECE_SIDES)[number], mm: number) {
  const hit = root.querySelector<SVGLineElement>(`.sc-live line.piece-hit[data-piece-wall="${PIECE_SIDES.indexOf(side)}"]`);
  if (!hit) throw new Error(`no ${side} wall grip on the selected piece`);
  await pressLine(hit, mm * liveScale(root));
}

/** Tap gap `id` on the live plan (#202): it is selected. */
export async function tapGap(root: HTMLElement, id: string) {
  const hit = root.querySelector(`.sc-live [data-gap="${id}"]`);
  if (!hit) throw new Error(`no gap ${id} on the plan`);
  await userEvent.click(hit);
  await expect(liveOf(root).selection).toEqual({ kind: "gap", id });
}

/** The live plan's gaps' ids. */
export const gapIds = (root: HTMLElement) => liveOf(root).result.layout.gaps.map((g) => g.id);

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

/**
 * Set divider `id`'s seam mode to `mode` as the inspector's Auto / Split / Joined did (`setSeam`; Split
 * through `enableSeam`, the dividers it ends at too), then select it. The plan has no control for it
 * since #202: the bar's Separate and Join go between Split and Auto, and a tap on an auto seam's line
 * selects nothing where neither Join nor Merge applies (#224).
 */
export async function setSeamMode(root: HTMLElement, id: string, mode: SeamMode) {
  const live = liveOf(root);
  const next = mode === "on" ? enableSeam(live.design.layout, id) : setSeam(live.design.layout, id, mode);
  await expect(live.edit(next, () => ({ kind: "divider", id })), `${id} seam ${mode}`).toBe(true);
}

/** A finger notch in the centre of the wall selected, as the inspector's Finger notch, Centre, does: the plan has no control for it. */
export async function notchSelected(root: HTMLElement) {
  const live = liveOf(root);
  const sel = live.selection;
  if (sel?.kind !== "divider") throw new Error("no wall selected");
  await expect(live.edit(setNotch(live.design.layout, sel.id, {}), () => sel), `notch on ${sel.id}`).toBe(true);
}

/** Open design file `text` on the live plan, as the editor's Open design file does (#264). */
export async function openFile(root: HTMLElement, text: string) {
  await expect(liveOf(root).open(text), "the file opens").toBe(true);
}

/** Type into a Design-tab field (`set` on a draft) as the editor applies it after a pause; `builds`: whether the design builds after. */
export async function typeField(root: HTMLElement, set: (draft: Design) => void, builds = true) {
  await expect(liveOf(root).form(set), builds ? "the design builds" : "nothing builds").toBe(builds);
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
 * the layout got there), what it selects where it says, and the step's checks (check.ts): warnings, gaps, closed tiles, size labels
 * clear of floor seams, and what its `expect` says.
 */
export async function atStep(root: HTMLElement, step: Step) {
  const { design, result, selection } = liveOf(root);
  if (step.select) await expect(selection, `selection at "${step.label}"`).toEqual(step.select);
  await expect(boxes(result.layout.compartments), `compartments at "${step.label}"`).toEqual(boxes(generate(step.design).layout.compartments));
  for (const c of stepChecks(design, result, step.expect)) await expect(c.got, `${c.what} at "${step.label}"`).toEqual(c.want);
}
