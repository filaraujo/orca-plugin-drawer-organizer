import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { Action } from "../../actionbar.js";
import type { Design, LayoutNode, PieceSide } from "../../../core/index.js";
import type { PieceWallDrag } from "../../dragstart.js";
import type { PlanAction } from "../../planactions.js";
import type { Selection } from "../../plan.js";
import type { SizeAxis } from "../../resize.js";
import { useStore, type EditorState, type EditorStore } from "../../store.js";
import { cx } from "../../cx.js";
import { Seg } from "../Controls/Controls.js";
import { Icon } from "../Icon/Icon.js";
import { DesignTab } from "./DesignTab.js";
import { SelectionTab } from "./SelectionTab.js";

export type Built = NonNullable<EditorState["good"]>;

/** What the inspector asks of the Editor: its edits, and the values it keeps between draws. */
export interface InspectorApi {
  /** Edits the layout and records it for undo; without `force`, a layout that can't be built is refused (`false`). */
  editLayout(layout: LayoutNode, force?: boolean): boolean;
  /** Edits the whole design (a stretch's notch) and records it for undo. */
  editDesign(make: (d: Design) => Design, force?: boolean): boolean;
  /** A plan action as a button's action: its edit, then its selection. */
  wire(a: PlanAction): Action;
  /** A divider's actions; while `dragging`, the ones it had before the drag. */
  dividerActions(good: Built, v: Built["result"]["layout"]["dividers"][number], selection: Selection, dragging: boolean): Action[];
  /** The selected compartment's size rows; while `dragging`, without trying how far its piece's walls go. */
  sizeRows(good: Built, selection: Selection, wallPick: EditorState["wallPick"], dragging: boolean): SizeAxis[];
  pieceWall(d: Design, ids: readonly string[], side: PieceSide): PieceWallDrag | null;
  /** A Design tab field typed in: applied once typing stops. */
  formEdit(change: (d: Design) => void): void;
  /** A Design tab choice picked: the form shows it at once, the design follows a frame later. */
  formPick(change: (d: Design) => void): void;
  /** The scoop radius to bring back when the floor's scoop is picked again. */
  lastScoop: { mm: number };
  toast(text: string, kind?: "ok" | "err"): void;
}

export interface InspectorProps {
  store: EditorStore;
  api: InspectorApi;
}

/** The Editor's side panel: the Selection tab for what's tapped on the plan, the Design tab for the whole design. */
export function Inspector({ store, api }: InspectorProps) {
  const tab = useStore(store, (s) => s.tab);
  return (
    <>
      <div>
        <Seg
          options={[
            { value: "sel", label: "Selection" },
            { value: "design", label: "Design" },
          ]}
          current={tab}
          onPick={(v) => store.set({ tab: v })}
          className="seg box-border h-40 gap-3 rounded-8 bg-soft p-3 touch:h-auto [&_button]:h-34 [&_button]:rounded-6 touch:[&_button]:h-auto touch:[&_button]:min-h-44"
        />
      </div>
      <div className="insp-panel">{tab === "design" ? <DesignTab store={store} api={api} /> : <SelectionTab store={store} api={api} />}</div>
    </>
  );
}

/** A panel's head: what's selected, its size or name, a line about it, and the clear button. */
export function PanelHead({ kind, title, sub, onClear }: { kind: string; title: ReactNode; sub?: ReactNode; onClear?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-8">
      <div>
        <p className="m-0 text-12 font-semibold text-muted">{kind}</p>
        <h2 className="mt-2 text-20 font-semibold">{title}</h2>
        {sub !== null && sub !== undefined && sub !== false && <p className="mt-2 flex items-center gap-6 text-13 whitespace-pre text-muted">{sub}</p>}
      </div>
      <div className="flex flex-none gap-2">{onClear && <ClearButton onClear={onClear} />}</div>
    </div>
  );
}

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <button type="button" className="ib h-32 w-32 rounded-7 border-0 bg-transparent text-muted2 hover:enabled:bg-soft disabled:cursor-default disabled:opacity-35 touch:min-h-44 touch:min-w-44" aria-label="Clear selection" title="Clear selection · Esc" onClick={onClear}>
      <Icon name="close" size={16} />
    </button>
  );
}

export function Section({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="flex flex-col border-t border-line-soft pt-12 pb-8 [&_.pseg_button]:w-auto [&_.pseg_button]:min-w-0 [&_.pseg_button]:flex-1">
      <div className="flex min-h-28 items-center justify-between pb-4 text-12 font-semibold text-muted">
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}

export const ErrLine = ({ text = "" }: { text?: string }) => (
  <p className="errt -mt-6 mb-4" hidden={!text}>
    {text}
  </p>
);

/** A piece's name over a bar in `--pc`; bigger in the panel's title. */
const NAME = "inline-block border-b-3 border-b-(--pc) px-2 pb-2 text-15 leading-[1.1] font-bold in-[h2]:border-b-4 in-[h2]:pb-1 in-[h2]:text-24 in-[h2]:leading-none";

/** A piece's name in its colour. */
export const PieceName = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className={cx(NAME, "text-ink")} style={{ "--pc": color } as CSSProperties}>
    {children}
  </span>
);

/** A side with no piece (an empty compartment), named in grey. */
export const EmptyName = ({ children }: { children: ReactNode }) => <span className={cx(NAME, "text-muted [--pc:var(--line2)]")}>{children}</span>;

/** A row of the pieces list: the piece's name in its colour and its size. */
export function PieceRow({ name, color, size }: { name: string; color: string; size: readonly [string, string] }) {
  return (
    <div className="flex min-h-36 items-center gap-8 text-[13.5px]" data-piece-row>
      <b className="inline-block border-b-3 border-b-(--pc) px-2 pb-2 text-17 leading-[1.1] font-bold" style={{ "--pc": color } as CSSProperties}>
        {name}
      </b>
      <span className="ml-auto text-muted tabular-nums">{`${size[0]} × ${size[1]} mm`}</span>
    </div>
  );
}

/** `parts` with `sep` between them. */
export const joined = (parts: ReactNode[], sep: ReactNode) => parts.map((p, i) => <Fragment key={i}>{i > 0 && sep}{p}</Fragment>);
