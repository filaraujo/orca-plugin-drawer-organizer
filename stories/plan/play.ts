import { expect, userEvent } from "storybook/test";
import { planDesign, type Axis, type Compartment, type Design } from "../../src/core/index.js";
import type { SplitSpec } from "../../src/app/split.js";
import { stepChecks } from "../../test/scenarios/check.js";
import { liveOf } from "./live.js";
import type { Step } from "../../test/scenarios/scenario.js";

export async function tapCell(root: HTMLElement, id: string) {
  const hit = root.querySelector(`.sc-live rect[data-cell="${id}"]`);
  if (!hit) throw new Error(`no compartment ${id} on the plan`);
  await userEvent.click(hit);
  await expect(liveOf(root).selection).toEqual({ kind: "cell", id });
}

function barButton(root: HTMLElement, label: string): HTMLButtonElement {
  const bar = root.querySelector<HTMLElement>(`.sc-live [role="toolbar"][aria-label="Actions"]`);
  const button = bar && !bar.hidden ? [...bar.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.getAttribute("aria-label") === label) : undefined;
  if (!button) throw new Error(`no ${label} in the action bar`);
  return button;
}

export async function press(root: HTMLElement, label: string) {
  const button = barButton(root, label);
  await expect(button).toBeEnabled();
  await userEvent.click(button);
}

export async function refused(root: HTMLElement, label: string, why: string) {
  const button = barButton(root, label);
  await expect(button).toBeDisabled();
  await expect(button.title).toBe(`${label} · ${why}`);
  const { design, selection } = liveOf(root);
  button.click();
  await expect(liveOf(root).design, `${label} refused`).toBe(design);
  await expect(liveOf(root).selection).toEqual(selection);
}

export const liveScale = (root: HTMLElement) => liveOf(root).k;

async function pressLine(hit: SVGLineElement, px: number) {
  const svg = hit.ownerSVGElement!;
  const box = hit.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const across = hit.getAttribute("x1") === hit.getAttribute("x2");
  const at = (t: number) => ({ clientX: across ? x + t : x, clientY: across ? y : y - t, pointerId: 1, button: 0, bubbles: true, isPrimary: true });
  hit.dispatchEvent(new PointerEvent("pointerdown", at(0)));
  for (const t of px ? [px / 4, px / 2, px] : []) {
    svg.dispatchEvent(new PointerEvent("pointermove", at(t)));
    await new Promise(requestAnimationFrame);
  }
  svg.dispatchEvent(new PointerEvent("pointerup", at(px)));
  hit.dispatchEvent(new MouseEvent("click", { ...at(px) }));
}

function hitLine(root: HTMLElement, id: string, seam = false, stretch?: readonly string[]): SVGLineElement {
  const tap = stretch ? `[data-stretch="${stretch.join(" ")}"]` : ":not([data-stretch])";
  const hit = root.querySelector<SVGLineElement>(`.sc-live line[data-div="${id}"]${seam ? `[data-seam][role="button"]${tap}` : ":not([data-seam])"}`);
  if (!hit) throw new Error(`no ${seam ? `tappable seam${stretch ? ` stretch ${stretch.join(" ")}` : ""}` : "divider"} ${id} on the plan`);
  return hit;
}

export const dragWall = (root: HTMLElement, id: string, px: number) => pressLine(hitLine(root, id), px);

export async function tapWall(root: HTMLElement, id: string) {
  await pressLine(hitLine(root, id), 0);
  await expect(liveOf(root).selection).toEqual({ kind: "divider", id });
}

export async function tapSeam(root: HTMLElement, id: string, stretch?: readonly string[]) {
  await pressLine(hitLine(root, id, true, stretch), 0);
  await expect(liveOf(root).selection).toEqual(stretch ? { kind: "divider", id, stretch } : { kind: "divider", id });
}

const PIECE_SIDES = ["left", "right", "front", "back"] as const;

export async function pushWall(root: HTMLElement, side: (typeof PIECE_SIDES)[number], mm: number) {
  const hit = root.querySelector<SVGLineElement>(`.sc-live line[data-piece-wall="${PIECE_SIDES.indexOf(side)}"]`);
  if (!hit) throw new Error(`no ${side} wall grip on the selected piece`);
  await pressLine(hit, mm * liveScale(root));
}

export async function tapGap(root: HTMLElement, id: string) {
  const hit = root.querySelector(`.sc-live [data-gap="${id}"]`);
  if (!hit) throw new Error(`no gap ${id} on the plan`);
  await userEvent.click(hit);
  await expect(liveOf(root).selection).toEqual({ kind: "gap", id });
}

export const gapIds = (root: HTMLElement) => liveOf(root).result.layout.gaps.map((g) => g.id);

function panelButton(root: HTMLElement, label: string): HTMLButtonElement {
  const button = [...root.querySelectorAll<HTMLButtonElement>(".sc-live .sc-sel button")].find((b) => b.textContent?.trim() === label || b.getAttribute("aria-label") === label);
  if (!button) throw new Error(`no ${label} in the Selection panel`);
  return button;
}

async function tapPanel(root: HTMLElement, label: string) {
  const button = panelButton(root, label);
  await expect(button).toBeEnabled();
  await userEvent.click(button);
}

async function typePanel(root: HTMLElement, label: string, text: string) {
  const input = root.querySelector<HTMLInputElement>(`.sc-live .sc-sel input[aria-label="${label}"]`);
  if (!input) throw new Error(`no ${label} field in the Selection panel`);
  await userEvent.clear(input);
  await userEvent.type(input, text);
}

export async function splitSelected(root: HTMLElement, axis: Axis, spec: SplitSpec) {
  const sel = liveOf(root).selection;
  if (sel?.kind !== "cell") throw new Error("no compartment selected");
  if (spec.mode === "ratio") throw new Error("the Selection panel splits Equal or By size");
  await tapPanel(root, axis === "x" ? "Columns" : "Rows");
  const method = spec.mode === "equal" ? "Equal" : "By size";
  if (panelButton(root, "Split method").textContent?.trim() !== method) {
    await tapPanel(root, "Split method");
    await tapPanel(root, method);
  }
  if (spec.mode === "equal") await typePanel(root, "Parts", String(spec.n));
  else await typePanel(root, (axis === "x" ? ["Left part", "Right part"] : ["Front part", "Back part"])[spec.fromEnd ? 1 : 0], String(spec.mm));
  const { design } = liveOf(root);
  await tapPanel(root, "Split");
  await expect(liveOf(root).design, `split ${sel.id}`).not.toBe(design);
}

export async function notchSelected(root: HTMLElement) {
  const sel = liveOf(root).selection;
  if (sel?.kind !== "divider") throw new Error("no wall selected");
  await tapPanel(root, "Centre");
  await expect(liveOf(root).selection).toEqual(sel);
}

export async function openFile(root: HTMLElement, text: string) {
  await expect(liveOf(root).open(text), "the file opens").toBe(true);
}

export async function typeField(root: HTMLElement, set: (draft: Design) => void, builds = true) {
  await expect(liveOf(root).form(set), builds ? "the design builds" : "nothing builds").toBe(builds);
}

export function sizeOf(root: HTMLElement, id: string, axis: Axis): number {
  const c = liveOf(root).result.layout.compartments.find((x) => x.id === id);
  if (!c) throw new Error(`no compartment ${id}`);
  return axis === "x" ? c.w : c.d;
}

export async function sized(root: HTMLElement, axis: Axis, ids: string[], mm?: number) {
  const want = mm ?? sizeOf(root, ids[0], axis);
  for (const id of ids) await expect(sizeOf(root, id, axis), `${id} ${axis === "x" ? "width" : "depth"}`).toBeCloseTo(want, 3);
}

const boxes = (cs: Compartment[]) =>
  Object.fromEntries(cs.map((c) => [c.id, [c.x, c.y, c.w, c.d].map((v) => Math.round(v * 100) / 100)]));

export async function atStep(root: HTMLElement, step: Step) {
  const { design, result, selection } = liveOf(root);
  if (step.select) await expect(selection, `selection at "${step.label}"`).toEqual(step.select);
  await expect(boxes(result.layout.compartments), `compartments at "${step.label}"`).toEqual(boxes(planDesign(step.design).layout.compartments));
  for (const c of stepChecks(design, result, step.expect)) await expect(c.got, `${c.what} at "${step.label}"`).toEqual(c.want);
}

/** The size labels too long for their compartment, which the plan hides: a tap there goes to what is under them. */
export async function hiddenLabelsLetTapsThrough(root: HTMLElement) {
  const hidden = [...root.querySelectorAll<SVGGElement>(".sc-live g[data-cell]")].filter((g) => getComputedStyle(g).opacity === "0");
  await expect(hidden.length, "hidden size labels").toBeGreaterThan(0);
  for (const g of hidden) {
    g.scrollIntoView({ block: "center" });
    const { left, top, width, height } = g.getBoundingClientRect();
    const hit = document.elementFromPoint(left + width / 2, top + height / 2);
    await expect(hit?.matches("svg[data-plan] rect, svg[data-plan] line"), `a tap on ${g.dataset.cell}'s hidden label reaches the plan`).toBe(true);
  }
}
