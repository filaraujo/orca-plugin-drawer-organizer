import { useLayoutEffect, useRef, useState } from "react";
import { MARK_NAMES, SWATCH_COLORS, type MarkKind } from "../../legend.js";
import { Icon } from "../Icon/Icon.js";
import "./Legend.css";

/** The plan's Legend: a corner button, shown while the plan has marks, that opens a list of them. Hovering a row highlights its marks on the plan. */
export function Legend({ marks, highlight }: { marks: MarkKind[]; highlight: (kind: MarkKind | null) => void }) {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(marks);
  if (seen !== marks) {
    setSeen(marks);
    if (!marks.length) setOpen(false);
  }
  const button = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", esc, true);
      highlight(null);
    };
  }, [open, marks, highlight]);

  return (
    <>
      <button
        ref={button}
        type="button"
        className="lv-ctl lv-legend"
        aria-label="Legend"
        title="Legend"
        aria-pressed={open}
        aria-expanded={open}
        hidden={!marks.length}
        onClick={() => setOpen(!open)}
      >
        <Icon name="legend" size={18} strokeWidth={2.2} />
      </button>
      <div ref={pop} className="lv-pop" role="dialog" aria-label="Legend" hidden={!open}>
        {open &&
          marks.map((kind) => (
            <div key={kind} className="lg-row" data-mark={kind} onPointerEnter={() => highlight(kind)} onPointerLeave={() => highlight(null)}>
              <Swatch kind={kind} />
              <span>{MARK_NAMES[kind]}</span>
            </div>
          ))}
      </div>
    </>
  );
}

function Swatch({ kind }: { kind: MarkKind }) {
  if (kind === "height")
    return (
      <i className="lg-sw lg-h">
        <span>H</span>
        <b>40</b>
      </i>
    );
  if (kind === "shrunk") return <i className="lg-sw lg-shrunk">72</i>;
  const [a, b] = SWATCH_COLORS[kind] ?? ["#fff", "#fff"];
  const ink = { className: "k" };
  return (
    <svg className="lg-sw" width={26} height={16} viewBox="0 0 26 16" aria-hidden="true">
      {kind !== "notch" && (
        <>
          <rect x={0} y={0} width={11.5} height={16} fill={a} />
          <rect x={14.5} y={0} width={11.5} height={16} fill={b} />
        </>
      )}
      {kind === "seam" && (
        <>
          <rect x={8.5} y={0} width={3} height={16} {...ink} />
          <rect x={14.5} y={0} width={3} height={16} {...ink} />
        </>
      )}
      {kind === "forced" && (
        <>
          <rect x={9.5} y={0} width={7} height={3} {...ink} />
          <rect x={9.5} y={13} width={7} height={3} {...ink} />
        </>
      )}
      {kind === "notch" && (
        <>
          <rect x={0} y={6.5} width={7} height={3} {...ink} />
          <rect x={7} y={6.5} width={12} height={3} fill="#C3C9D0" />
          <rect x={19} y={6.5} width={7} height={3} {...ink} />
        </>
      )}
    </svg>
  );
}
