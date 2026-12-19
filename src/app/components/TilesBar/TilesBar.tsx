import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type Ref } from "react";
import { mm } from "../../format.js";
import { itemModel } from "../../itemModel.js";
import { stripItems } from "../../plansession.js";
import { cx } from "../../cx.js";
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

  const pop = useRef<HTMLDivElement>(null);
  const shown = items.find((i) => i.key === picked);

  // The popover is placed from the bar's layout, so it moves when the window does.
  useLayoutEffect(() => {
    const el = pop.current;
    const tiles = el?.parentElement;
    if (!el || !tiles || !shown) return;
    const place = () => {
      const anchor = [...tiles.children].find((c) => c instanceof HTMLElement && c.dataset.key === shown.key);
      const caret = el.querySelector<HTMLElement>("[data-caret]");
      if (!anchor || !caret) return;
      el.removeAttribute("data-below");
      el.style.left = el.style.top = "";
      const b = tiles.getBoundingClientRect();
      const ox = b.left + tiles.clientLeft;
      const oy = b.top + tiles.clientTop;
      const a = anchor.getBoundingClientRect();
      const cx = a.left + a.width / 2 - ox;
      const left = Math.max(0, Math.min(cx - 58, tiles.clientWidth - el.offsetWidth));
      const scroller = tiles.parentElement!.getBoundingClientRect();
      const below = a.top - el.offsetHeight - 10 < scroller.top;
      el.toggleAttribute("data-below", below);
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
    (el.querySelector<HTMLElement>("[data-fix]") ?? el.querySelector<HTMLElement>('button[aria-label="Close"]'))?.focus();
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
  const look = bad
    ? on
      ? "bg-warn-tint shadow-[inset_0_0_0_2px_var(--warn)]"
      : "bg-warn-tint shadow-[inset_0_0_0_1px_var(--warn)]"
    : cell
      ? on
        ? "bg-transparent shadow-[inset_0_0_0_2px_var(--accent),0_0_0_2px_var(--white),0_0_0_3.5px_var(--accent)]"
        : "bg-transparent shadow-[inset_0_0_0_1px_var(--line)] group-hover:shadow-[inset_0_0_0_1.5px_var(--solid)]"
      : on
        ? "bg-accent-bg shadow-[inset_0_0_0_2px_var(--accent)]"
        : "bg-soft group-hover:bg-soft-hover group-hover:shadow-[inset_0_0_0_1.5px_var(--dot,#9AA1AA)]";
  return (
    <div
      className={cx("group relative h-88 min-w-88 flex-none", fresh && "animate-[ti-pop_.5s_ease-out] motion-reduce:animate-none")}
      data-key={item.key}
      style={cell && !bad ? ({ "--solid": item.color.solid } as CSSProperties) : undefined}
      onMouseEnter={cell ? () => onHover(item.id) : undefined}
      onMouseLeave={cell ? () => onHover(null) : undefined}
    >
      <button
        type="button"
        className={cx("flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-7 border-0 px-4 py-6 text-ink", look)}
        aria-pressed={on}
        aria-expanded={on}
        aria-label={`${nameOf(item)}${bad ? ", has a problem" : ""}`}
        onClick={onClick}
      >
        {item.kind === "setting" ? (
          <>
            <span className={cx("text-12 font-semibold", bad && "text-warn-ink")}>{item.label}</span>
            <b className={cx("text-13 font-semibold tabular-nums", bad && "text-warn-ink")}>{item.value}</b>
          </>
        ) : (
          <>
            <Model item={item} box={{ w: 56, h: 38 }} />
            <b className="text-12 font-semibold">{nameOf(item)}</b>
            <Size
              dims={item.dims}
              className={bad ? "whitespace-nowrap text-11 text-warn-ink tabular-nums [&_b]:font-bold" : "whitespace-nowrap text-11 text-muted2 tabular-nums [&_b]:font-bold"}
            />
          </>
        )}
      </button>
    </div>
  );
}

function Popover({ ref, item, onClose, onFix }: { ref: Ref<HTMLDivElement>; item: BarItem; onClose: () => void; onFix: (p: BarProblem) => void }) {
  const facts = item.kind === "piece" && !item.problems.length ? item : null;
  return (
    <div
      ref={ref}
      className="group/tpop absolute z-20 flex w-380 max-w-full flex-col gap-8 rounded-10 border border-line bg-white pt-10 pr-12 pb-12 pl-14 shadow-[0_4px_14px_rgba(20,25,30,.08)]"
      role="dialog"
      aria-label={nameOf(item)}
      data-tile-pop
    >
      <div className="flex min-h-30 items-center gap-8 text-13 [&_b]:font-semibold">
        {item.kind === "setting" ? (
          <>
            <b>{item.label}</b>
            <span className="text-muted2 tabular-nums">{item.value}</span>
          </>
        ) : (
          <>
            {facts ? (
              <span className="h-14 w-14 flex-none rounded-4 shadow-[inset_0_0_0_1px_rgba(0,0,0,.12)]" style={{ background: facts.color.solid }} />
            ) : (
              <Model item={item} box={{ w: 40, h: 30 }} />
            )}
            <b>{nameOf(item)}</b>
            <Size dims={item.dims} className="text-muted2 tabular-nums" unit=" mm" />
          </>
        )}
        <span className="min-w-0 flex-1" />
        <button
          type="button"
          className="inline-flex h-28 w-28 flex-none cursor-pointer items-center justify-center rounded-6 border-0 bg-white p-0 text-muted2 touch:min-h-44 touch:min-w-44"
          aria-label="Close"
          onClick={onClose}
        >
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
          <div key={i} className={ROW}>
            <span className="flex-1 text-13 leading-[1.4] font-medium text-warn-ink">{p.message}</span>
            {p.fix && (
              <button
                type="button"
                className="inline-flex items-center justify-center gap-8 h-40 min-w-64 px-14 rounded-8 border border-[#F0B66A] bg-[#FFFBF5] text-13 font-semibold whitespace-nowrap text-[#7A3A06] cursor-pointer touch:h-auto touch:min-h-44"
                data-fix
                onClick={() => onFix(p)}
              >
                Fix
              </button>
            )}
          </div>
        ))
      )}
      <span
        className="absolute -bottom-7 h-12 w-12 rotate-45 border-r border-b border-line bg-white group-data-[below]/tpop:top-[-7px] group-data-[below]/tpop:bottom-auto group-data-[below]/tpop:rotate-225"
        data-caret
      />
    </div>
  );
}

const ROW = "flex min-h-40 items-center gap-12 border-t border-soft-alt pt-8";

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className={ROW}>
    <span className="w-96 flex-none text-13 leading-[1.4] font-normal text-muted">{k}</span>
    <span className="flex-1 text-13 leading-[1.4] font-medium text-ink tabular-nums">{v}</span>
  </div>
);

function Model({ item, box }: { item: BarItem; box: { w: number; h: number } }) {
  return <span className="flex h-40 flex-none items-center justify-center [&_svg]:block" dangerouslySetInnerHTML={item.model ? { __html: itemModel(item.model, box) } : undefined} />;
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
