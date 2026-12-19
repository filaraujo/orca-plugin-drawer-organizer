import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { mm } from "../../format.js";
import { itemModel } from "../../itemModel.js";
import { stripItems } from "../../plansession.js";
import { useStore, type EditorStore } from "../../store.js";
import type { BarItem, BarProblem, Dim } from "../../tilebar.js";
import { Icon } from "../Icon/Icon.js";
import "./TilesBar.css";

const NONE: ReadonlySet<string> = new Set();

const nameOf = (item: BarItem) => (item.kind === "setting" ? item.label : item.kind === "piece" ? item.name : item.id);

/**
 * The tiles bar under the plan: an item per printed piece, problems in red, and the picked
 * item's details in a popover above it. `pick` opens an item's popover, or closes it with `null`.
 */
export function TilesBar({ store, pick, onFix }: { store: EditorStore; pick: (key: string | null) => void; onFix: (p: BarProblem, item: BarItem) => void }) {
  const design = useStore(store, (s) => s.design);
  const result = useStore(store, (s) => s.result);
  const problems = useStore(store, (s) => s.problems);
  const picked = useStore(store, (s) => s.picked);
  const freshNow = useStore(store, (s) => s.fresh);
  const items = useMemo(() => (design ? stripItems(design, result, problems) : []), [design, result, problems]);

  // Items a fix just made stay marked new until the bar next changes or another item is picked.
  const [marked, setMarked] = useState<{ keys: ReadonlySet<string>; items: BarItem[]; picked: string | null } | null>(null);
  if (freshNow.size && marked?.keys !== freshNow) setMarked({ keys: freshNow, items, picked });
  const fresh = marked && marked.items === items && marked.picked === picked ? marked.keys : NONE;

  useLayoutEffect(() => {
    const { picked, hoverPiece, fresh } = store.get();
    store.set({
      picked: picked && !items.some((i) => i.key === picked) ? null : picked,
      hoverPiece: hoverPiece && !items.some((i) => i.kind === "piece" && i.id === hoverPiece) ? null : hoverPiece,
      fresh: fresh.size ? new Set() : fresh,
    });
  }, [store, items, freshNow]);

  // A click outside the bar and its popover closes the popover. Heard before React's handlers, so a
  // click that picks a compartment on the plan closes it and then opens the one that compartment is in.
  useEffect(() => {
    if (!picked) return;
    const outside = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.(".titem, .tpop")) pick(null);
    };
    document.addEventListener("click", outside, true);
    return () => document.removeEventListener("click", outside, true);
  }, [picked, pick]);

  const pop = useRef<HTMLDivElement>(null);
  const shown = items.find((i) => i.key === picked);

  // The popover is placed from the bar's layout, so it moves when the window does.
  useLayoutEffect(() => {
    const el = pop.current;
    const tiles = el?.parentElement;
    if (!el || !tiles || !shown) return;
    const place = () => {
      const anchor = [...tiles.children].find((c) => c instanceof HTMLElement && c.dataset.key === shown.key);
      const caret = el.querySelector<HTMLElement>(".tpop-caret");
      if (!anchor || !caret) return;
      el.classList.remove("below");
      el.style.left = el.style.top = "";
      const b = tiles.getBoundingClientRect();
      const ox = b.left + tiles.clientLeft;
      const oy = b.top + tiles.clientTop;
      const a = anchor.getBoundingClientRect();
      const cx = a.left + a.width / 2 - ox;
      const left = Math.max(0, Math.min(cx - 58, tiles.clientWidth - el.offsetWidth));
      const scroller = tiles.parentElement!.getBoundingClientRect();
      const below = a.top - el.offsetHeight - 10 < scroller.top;
      el.classList.toggle("below", below);
      el.style.left = `${left}px`;
      el.style.top = `${below ? a.bottom - oy + 10 : a.top - oy - el.offsetHeight - 10}px`;
      caret.style.left = `${cx - left - 6}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [shown]);

  // Focus in the bar moves into a popover as it opens, once it is placed.
  useLayoutEffect(() => {
    const el = pop.current;
    if (!el?.parentElement?.contains(document.activeElement)) return;
    (el.querySelector<HTMLElement>(".btn.fix") ?? el.querySelector<HTMLElement>(".tpop-x"))?.focus();
  }, [picked, items]);

  if (!design) return null;
  return (
    <>
      {items.map((item) => (
        <Item
          key={item.key}
          item={item}
          on={picked === item.key}
          fresh={fresh.has(item.key)}
          onClick={() => pick(store.get().picked === item.key ? null : item.key)}
          onHover={(id) => store.set({ hoverPiece: id })}
        />
      ))}
      {shown && <Popover ref={pop} item={shown} onClose={() => pick(null)} onFix={(p) => onFix(p, shown)} />}
    </>
  );
}

function Item({
  item,
  on,
  fresh,
  onClick,
  onHover,
}: {
  item: BarItem;
  on: boolean;
  fresh: boolean;
  onClick: () => void;
  onHover: (id: string | null) => void;
}) {
  const bad = item.problems.length > 0;
  const cell = item.kind === "piece";
  return (
    <div
      className={`titem${bad ? " problem" : ""}${cell && !bad ? " cell" : ""}${on ? " on" : ""}${fresh ? " new" : ""}`}
      data-key={item.key}
      style={cell && !bad ? ({ "--solid": item.color.solid } as CSSProperties) : undefined}
      onMouseEnter={cell ? () => onHover(item.id) : undefined}
      onMouseLeave={cell ? () => onHover(null) : undefined}
    >
      <button type="button" className="ti-main" aria-pressed={on} aria-expanded={on} aria-label={`${nameOf(item)}${bad ? ", has a problem" : ""}`} onClick={onClick}>
        {item.kind === "setting" ? (
          <>
            <span className="ti-label">{item.label}</span>
            <b className="ti-value">{item.value}</b>
          </>
        ) : (
          <>
            <Model item={item} box={{ w: 56, h: 38 }} />
            <b className="ti-id">{nameOf(item)}</b>
            <Size dims={item.dims} className="ti-size" />
          </>
        )}
      </button>
    </div>
  );
}

function Popover({ ref, item, onClose, onFix }: { ref: Ref<HTMLDivElement>; item: BarItem; onClose: () => void; onFix: (p: BarProblem) => void }) {
  const facts = item.kind === "piece" && !item.problems.length ? item : null;
  return (
    <div ref={ref} className="tpop" role="dialog" aria-label={nameOf(item)}>
      <div className="tpop-head">
        {item.kind === "setting" ? (
          <>
            <b>{item.label}</b>
            <span className="num">{item.value}</span>
          </>
        ) : (
          <>
            {facts ? <span className="sw" style={{ background: facts.color.solid }} /> : <Model item={item} box={{ w: 40, h: 30 }} />}
            <b>{nameOf(item)}</b>
            <Size dims={item.dims} className="num" unit=" mm" />
          </>
        )}
        <span className="grow" />
        <button type="button" className="tpop-x" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={14} />
        </button>
      </div>
      {facts ? (
        <>
          <Row k="Height" v={`${mm(facts.height)} mm`} />
          {facts.ids.length > 1 && <Row k="Compartments" v={String(facts.ids.length)} />}
        </>
      ) : (
        item.problems.map((p, i) => (
          <div key={i} className="tpop-row">
            <span>{p.message}</span>
            {p.fix && (
              <button type="button" className="btn fix" onClick={() => onFix(p)}>
                Fix
              </button>
            )}
          </div>
        ))
      )}
      <span className="tpop-caret" />
    </div>
  );
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="tpop-row">
    <span className="k">{k}</span>
    <span className="v num">{v}</span>
  </div>
);

function Model({ item, box }: { item: BarItem; box: { w: number; h: number } }) {
  return <span className="ti-pic" dangerouslySetInnerHTML={item.model ? { __html: itemModel(item.model, box) } : undefined} />;
}

function Size({ dims, className, unit = "" }: { dims: Dim[]; className: string; unit?: string }) {
  const parts: ReactNode[] = dims.flatMap((x, k) => [k ? " × " : "", x.big ? <b key={k}>{x.text}</b> : x.text]);
  return (
    <span className={className}>
      {parts}
      {unit}
    </span>
  );
}
