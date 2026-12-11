// Draws a scenario for the plan stories (#236): one read-only plan per step, in
// a row, with the check list beside them. The plan is the editor's own
// (createPlan), fed by the same planInput(); generate() needs initGeometry().
import { generate, insertSize, type Design } from "../core/index.js";
import { h } from "../app/dom.js";
import { createPlan, STRIP_GAP, STRIP_PX, type PlanEvents, type PlanFrame, type Selection } from "../app/plan.js";
import { planInput } from "../app/planinput.js";
import { explodeLayout } from "../app/pieces.js";
import { withTileNames } from "../app/tilebar.js";
import type { Scenario } from "./scenario.js";

/** Each step's plan fits this box, px. */
const BOX = { w: 340, h: 300 };
/** Room round the insert: the rulers on the front and left, a little elsewhere, px. */
export const PAD = { l: STRIP_GAP + STRIP_PX + 8, b: STRIP_GAP + STRIP_PX + 8, r: 12, t: 12 };

/** px per mm for an insert `size` mm across, so its plan fits the box. */
export const planScale = (size: { w: number; d: number }) => Math.min((BOX.w - PAD.l - PAD.r) / size.w, (BOX.h - PAD.t - PAD.b) / size.d);

/** Static: the plan is read-only here, so nothing calls these. */
const inert: PlanEvents = { select() {}, dragStart() {}, pieceWallStart() {}, drag() {}, outerWall() {} };

/** One step's plan, as the editor draws it at Top, assembled. */
export function drawPlan(design: Design, selection: Selection = null): HTMLElement {
  const r = withTileNames(design, generate(design));
  const size = insertSize(design);
  const k = planScale(size);
  const frame: PlanFrame = {
    width: Math.ceil(PAD.l + size.w * k + PAD.r),
    height: Math.ceil(PAD.t + size.d * k + PAD.b),
    k,
    ox: PAD.l,
    oy: PAD.t + size.d * k,
    exploded: explodeLayout(r.tiles.map((t) => ({ id: t.id, ...t.footprint })), size, design.tileGap, 0),
    editable: false,
    labelOpacity: 1,
  };
  const host = h("div", { class: "sc-plan" });
  host.style.width = `${frame.width}px`;
  host.style.height = `${frame.height}px`;
  const plan = createPlan(host, inert, () => {});
  plan.setFrame(frame);
  plan.render(planInput(design, r, selection));
  return host;
}

/** A scenario: its steps' plans side by side, then what to check. */
export function drawScenario(s: Scenario): HTMLElement {
  return h(
    "div",
    { class: "sc" },
    h("div", { class: "sc-steps" }, ...s.steps.map((step, i) => h("figure", { class: "sc-step" }, drawPlan(step.design, step.select), h("figcaption", {}, `${i + 1}. ${step.label}`)))),
    h("div", { class: "sc-check" }, h("p", { class: "h" }, "Check"), h("ul", {}, ...s.check.map((c) => h("li", {}, c)))),
  );
}
