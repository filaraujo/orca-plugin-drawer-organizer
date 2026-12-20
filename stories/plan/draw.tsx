import { planDesign, insertSize, type Design } from "../../src/core/index.js";
import { Plan } from "../../src/app/components/Plan/Plan.js";
import { STRIP_GAP, STRIP_PX, type PlanEvents, type PlanFrame, type Selection } from "../../src/app/plan.js";
import { planInput } from "../../src/app/planinput.js";
import { explodeLayout } from "../../src/app/pieces.js";
import { withTileNames } from "../../src/app/tilebar.js";

const BOX = { w: 340, h: 300 };
export const PAD = { l: STRIP_GAP + STRIP_PX + 8, b: STRIP_GAP + STRIP_PX + 8, r: 12, t: 12 };

export const planScale = (size: { w: number; d: number }) => Math.min((BOX.w - PAD.l - PAD.r) / size.w, (BOX.h - PAD.t - PAD.b) / size.d);

const inert: PlanEvents = { select() {}, dragStart() {}, pieceWallStart() {}, drag() {}, outerWall() {} };

/** A scenario step's plan, drawn as the app draws it but not editable. `top`: room above it. */
export function StepPlan({ design, selection = null, top = 0 }: { design: Design; selection?: Selection; top?: number }) {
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
  return (
    <div className="sc-plan" style={{ width: frame.width, height: frame.height, marginTop: top || undefined }}>
      <Plan input={planInput(design, r, selection)} frame={frame} events={inert} />
    </div>
  );
}
