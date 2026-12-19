import { useLayoutEffect, useRef, type ReactNode } from "react";
import { GAP_MAX } from "../../camera.js";
import { cx } from "../../cx.js";
import { useStore } from "../../store.js";
import type { View } from "../../view.js";
import { Icon } from "../Icon/Icon.js";
import { Legend } from "../Legend/Legend.js";
import { Preview3D } from "../Preview3D/Preview3D.js";
import { CORNER, CTL } from "./ctl.js";

const at = ([x, y]: readonly [number, number]) => ({ transform: `translate(${x}px, ${y}px)` });

/** Where a control sits by default: centred on the top left, moved from there by its `transform`. */
const TOP_LEFT = "-left-16 -top-16";
/** The marks' svg layers, over the plan and the model. */
const MARKS = "absolute inset-0 w-full h-full overflow-visible pointer-events-none";
const OUTLINE = {
  sel: "fill-none stroke-accent [stroke-width:4] [stroke-linejoin:round]",
  hover: "fill-none stroke-accent [stroke-width:2] [stroke-dasharray:7_5]",
} as const;

/**
 * The live view (`view.ts`): `plan` on its tilting layer, the 3D model, the marks over them, the
 * plan/3D tab, explode chip, gap handle, reset zoom and the Legend; `children` float over it all.
 */
export function LiveView({ view, plan, children }: { view: View; plan: ReactNode; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => view.attach(host.current!), [view]);
  const o = useStore(view.overlay, (s) => s);
  const marks = useStore(view.legend.store, (s) => s.marks);
  const c = view.controls;
  const h = view.hostEvents;
  const tabLabel = o.is3d ? "Back to plan" : "View in 3D";
  const { outlines, name } = o.highlight;
  return (
    <div
      className="relative flex-[1_0_420px] min-h-[min(420px,60vh)] bg-white border border-line rounded-12 overflow-hidden touch-none select-none cursor-grab"
      ref={host}
      onPointerDown={(e) => h.pointerDown(e.nativeEvent)}
      onPointerMove={(e) => h.pointerMove(e.nativeEvent)}
      onPointerUp={(e) => h.pointerUp(e.nativeEvent)}
      onPointerCancel={(e) => h.pointerCancel(e.nativeEvent)}
      onClick={(e) => h.click(e.nativeEvent)}
    >
      <div className="absolute left-0 top-0 w-full h-full origin-[0_0] [&_svg]:block [&_svg]:overflow-visible" style={{ transform: o.planTransform }}>
        {plan}
      </div>
      <div className="absolute inset-0 pointer-events-none [&_canvas]:block [&_canvas]:w-full [&_canvas]:h-full" style={{ opacity: o.opacity }}>
        <Preview3D store={view.preview} />
      </div>
      <svg className={MARKS} aria-hidden="true" style={o.on ? { opacity: o.opacity } : undefined}>
        {o.gap && (
          <>
            <line x1={o.gap.line[0][0]} y1={o.gap.line[0][1]} x2={o.gap.line[1][0]} y2={o.gap.line[1][1]} className="stroke-accent [stroke-width:1.5] [stroke-dasharray:4_4]" />
            <g>
              <polygon points={o.gap.strip.points} className="fill-ruler" />
              <text className="text-11 font-semibold fill-muted2 [dominant-baseline:central]" textAnchor="middle" transform={o.gap.strip.transform}>
                {o.gap.strip.label}
              </text>
            </g>
          </>
        )}
      </svg>
      <svg className={MARKS} aria-hidden="true">
        {outlines.map((l, i) => (
          <polygon key={i} points={l.points} className={OUTLINE[l.kind]} opacity={l.opacity} />
        ))}
        {name && (
          <g opacity={name.opacity}>
            <rect x={name.x - name.w / 2} y={name.y - 11} width={name.w} height={22} rx={6} className="fill-accent" />
            <text x={name.x} y={name.y} className="text-13 font-bold fill-white [text-anchor:middle] [dominant-baseline:central]">
              {name.text}
            </text>
          </g>
        )}
      </svg>
      <button type="button" className={cx(CTL, TOP_LEFT, "cursor-pointer")} data-lv-ctl="" hidden={!o.on} style={at(o.tab)} aria-label={tabLabel} title={tabLabel} onClick={c.toggleMode}>
        <Icon name={o.is3d ? "plan" : "cube"} size={18} strokeWidth={2.2} />
      </button>
      <button
        type="button"
        className={cx(CTL, TOP_LEFT, "cursor-pointer")}
        data-lv-ctl=""
        aria-label="Explode tiles"
        title="Explode tiles"
        hidden={!o.on || !o.multi}
        aria-pressed={o.exploded}
        style={at([o.tab[0] + CHIP_RIGHT, o.tab[1]])}
        onClick={c.toggleExplode}
      >
        <Icon name="explode" size={18} strokeWidth={2.2} />
      </button>
      <button
        type="button"
        className={cx(CTL, TOP_LEFT, "cursor-ns-resize")}
        data-lv-ctl=""
        aria-label="Gap between layers"
        role="slider"
        aria-valuemin={0}
        aria-valuemax={GAP_MAX}
        aria-valuenow={o.gap?.mm}
        aria-valuetext={o.gap ? `${o.gap.mm} mm` : undefined}
        hidden={!o.gap}
        style={o.gap ? at(o.gap.at) : undefined}
        onPointerDown={(e) => c.gapDown(e.nativeEvent, e.currentTarget)}
        onPointerMove={(e) => c.gapMove(e.nativeEvent)}
        onPointerUp={c.gapEnd}
        onPointerCancel={c.gapEnd}
        onKeyDown={(e) => c.gapKey(e.nativeEvent)}
      >
        <Icon name="updown" size={16} strokeWidth={2.2} />
      </button>
      <button type="button" className={cx(CTL, CORNER, "right-52 cursor-pointer")} data-lv-ctl="" aria-label="Reset view" title="Reset view" hidden={!o.on || !o.zoomed} onClick={c.resetZoom}>
        <Icon name="reset" size={18} strokeWidth={2.2} />
      </button>
      <div className="contents" data-legendbox="">
        <Legend marks={marks} highlight={view.legend.highlight} />
      </div>
      {children}
    </div>
  );
}

/** The explode chip's distance right of the tab, px. */
const CHIP_RIGHT = 40;
