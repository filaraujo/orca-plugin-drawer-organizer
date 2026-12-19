import { Fragment, type CSSProperties, type ReactNode } from "react";
import type { Action } from "../../actionbar.js";
import type { Design, LayoutNode, PieceSide } from "../../../core/index.js";
import type { PieceWallDrag } from "../../dragstart.js";
import type { PlanAction } from "../../planactions.js";
import type { Selection } from "../../plan.js";
import type { SizeAxis } from "../../resize.js";
import { useEditor } from "../../contexts.js";
import { useStore, type EditorState, type EditorStore } from "../../store.js";
import { Seg } from "../Controls/Controls.js";
import { Icon } from "../Icon/Icon.js";
import { DesignTab } from "./DesignTab.js";
import { SelectionTab } from "./SelectionTab.js";
import "./Inspector.css";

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
  /** The Design tab's form was drawn again (shown, or `formKey` bumped): opens a section that has newly gone wrong. */
  formDrawn(): void;
  /** The Design tab shows `problems`: they're no longer new when the form is next drawn. */
  problemsShown(problems: string[]): void;
}

/** The Editor store and what the inspector asks of the Editor, from `EditorContext`. */
export interface Inspecting {
  store: EditorStore;
  api: InspectorApi;
}

/** The Editor's side panel: the Selection tab for what's tapped on the plan, the Design tab for the whole design. */
export const useInspector = (): Inspecting => {
  const { store, inspector } = useEditor();
  return { store, api: inspector };
};

export function Inspector() {
  const { store } = useInspector();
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
          className="seg tabs"
        />
      </div>
      <div className="insp-panel">{tab === "design" ? <DesignTab /> : <SelectionTab />}</div>
    </>
  );
}

/** A panel's head: what's selected, its size or name, a line about it, and the clear button. */
export function PanelHead({ kind, title, sub, onClear }: { kind: string; title: ReactNode; sub?: ReactNode; onClear?: () => void }) {
  return (
    <div className="insp-head">
      <div>
        <p className="ey">{kind}</p>
        <h2>{title}</h2>
        {sub !== null && sub !== undefined && sub !== false && <p className="sub">{sub}</p>}
      </div>
      <div className="hbtns">{onClear && <ClearButton onClear={onClear} />}</div>
    </div>
  );
}

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <button type="button" className="ib hb" aria-label="Clear selection" title="Clear selection · Esc" onClick={onClear}>
      <Icon name="close" size={16} />
    </button>
  );
}

export function Section({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="ssec">
      <div className="st">
        <span>{title}</span>
      </div>
      {children}
    </section>
  );
}

export const ErrLine = ({ text = "" }: { text?: string }) => (
  <p className="errt" hidden={!text}>
    {text}
  </p>
);

/** A piece's name in its colour. */
export const PieceName = ({ color, children }: { color: string; children: ReactNode }) => (
  <span className="pc" style={{ "--pc": color } as CSSProperties}>
    {children}
  </span>
);

/** A row of the pieces list: the piece's name in its colour and its size. */
export function PieceRow({ name, color, size }: { name: string; color: string; size: readonly [string, string] }) {
  return (
    <div className="prow">
      <b className="pc" style={{ "--pc": color } as CSSProperties}>
        {name}
      </b>
      <span className="m">{`${size[0]} × ${size[1]} mm`}</span>
    </div>
  );
}

/** `parts` with `sep` between them. */
export const joined = (parts: ReactNode[], sep: ReactNode) => parts.map((p, i) => <Fragment key={i}>{i > 0 && sep}{p}</Fragment>);
