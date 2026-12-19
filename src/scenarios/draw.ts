import { planDesign, insertSize, type Design } from "../core/index.js";
import { h } from "../app/dom.js";
import { STRIP_GAP, STRIP_PX, type PlanEvents, type PlanFrame, type Selection } from "../app/plan.js";
import { mountPlan } from "./mountplan.js";
import { planInput } from "../app/planinput.js";
import { explodeLayout } from "../app/pieces.js";
import { withTileNames } from "../app/tilebar.js";
import type { Scenario } from "./scenario.js";

const BOX = { w: 340, h: 300 };
export const PAD = { l: STRIP_GAP + STRIP_PX + 8, b: STRIP_GAP + STRIP_PX + 8, r: 12, t: 12 };

export const planScale = (size: { w: number; d: number }) => Math.min((BOX.w - PAD.l - PAD.r) / size.w, (BOX.h - PAD.t - PAD.b) / size.d);

const inert: PlanEvents = { select() {}, dragStart() {}, pieceWallStart() {}, drag() {}, outerWall() {} };

export function drawPlan(design: Design, selection: Selection = null): HTMLElement {
  const r = withTileNames(design, planDesign(design));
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
  };
  const host = h("div", { class: "sc-plan" });
  host.style.width = `${frame.width}px`;
  host.style.height = `${frame.height}px`;
  const plan = mountPlan(host, inert);
  plan.setFrame(frame);
  plan.render(planInput(design, r, selection));
  return host;
}

export function drawScenario(s: Scenario): HTMLElement {
  return h(
    "div",
    { class: "sc" },
    h("div", { class: "sc-steps" }, ...s.steps.map((step, i) => h("figure", { class: "sc-step" }, drawPlan(step.design, step.select), h("figcaption", {}, `${i + 1}. ${step.label}`)))),
    h("div", { class: "sc-check" }, h("p", { class: "h" }, "Check"), h("ul", {}, ...s.check.map((c) => h("li", {}, c)))),
  );
}
