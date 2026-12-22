import { Fragment, type ReactNode } from "react";
import type { Action } from "../../actionbar.js";
import type { Axis, Design, LayoutNode, PieceSide } from "../../../core/index.js";
import type { PieceWallDrag } from "../../dragstart.js";
import type { PlanAction } from "../../planactions.js";
import type { Selection } from "../../plan.js";
import type { SizeAxis } from "../../resize.js";
import { useInspector } from "../../contexts.js";
import { cx } from "../../cx.js";
import { useStore, type EditorState } from "../../store.js";
import { GlyphSeg, Seg } from "../Controls/Controls.js";
import { ErrorText } from "../ErrorText/ErrorText.js";
import { Icon } from "../Icon/Icon.js";
import { IconButton } from "../IconButton/IconButton.js";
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
  /** The Design tab's form was drawn again (shown, or `formKey` bumped): opens a section that has newly gone wrong. */
  formDrawn(): void;
  /** The Design tab shows `problems`: they're no longer new when the form is next drawn. */
  problemsShown(problems: string[]): void;
}


/** The Editor's side panel: the Selection tab for what's tapped on the plan, the Design tab for the whole design. */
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
          tabs
        />
      </div>
      <div data-panel={tab}>{tab === "design" ? <DesignTab /> : <SelectionTab />}</div>
    </>
  );
}

/** A panel's head: what's selected, its size or name, a line about it, and the clear button. */
export function PanelHead({ kind, title, sub, onClear }: { kind: string; title: ReactNode; sub?: ReactNode; onClear?: () => void }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <div>
        <p className="text-12 font-semibold text-muted">{kind}</p>
        <h2 className="mt-0.5 text-20 font-semibold">{title}</h2>
        {sub !== null && sub !== undefined && sub !== false && <p className="mt-0.5 flex items-center gap-1.5 text-13 whitespace-pre text-muted">{sub}</p>}
      </div>
      <div className="flex-none">{onClear && <ClearButton onClear={onClear} />}</div>
    </div>
  );
}

function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <IconButton label="Clear selection" bare className="text-muted2 hover:bg-soft touch:min-h-11 touch:min-w-11" title="Clear selection · Esc" onClick={onClear}>
      <Icon name="close" size={16} />
    </IconButton>
  );
}

/** A panel's section under its title; `action` is a control at the right of the title. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children?: ReactNode }) {
  return (
    <section className="flex flex-col border-t border-soft2 pt-3 pb-2">
      <div className="flex min-h-7 items-center justify-between pb-1 text-12 font-semibold text-muted">
        <span>{title}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

export const ErrLine = ({ text = "" }: { text?: string }) => (
  <ErrorText className="-mt-1.5 mb-1" hidden={!text}>
    {text}
  </ErrorText>
);

/** A row of controls in a section. */
export const ControlRow = ({ children }: { children: ReactNode }) => <div className="flex min-h-12 items-center gap-1.5">{children}</div>;

/** Two or more named choices in a section, one of them on. */
export const SectionSeg = <T extends string>(p: { options: { value: T; label: ReactNode }[]; current: T; onPick: (v: T) => void }) => <Seg {...p} className="mt-0.5 mb-1.5" />;

/** Which way a split cuts. */
export const SplitAxis = ({ axis, onPick, onHover }: { axis: Axis; onPick: (axis: Axis) => void; onHover?: (axis: Axis | null) => void }) => (
  <div className="pt-1 pb-0.5">
    <GlyphSeg
      options={[
        { value: "x", label: "Columns", glyph: "cols" },
        { value: "y", label: "Rows", glyph: "rows" },
      ]}
      current={axis}
      onPick={onPick}
      onHover={onHover}
    />
  </div>
);

export const SplitButton = ({ disabled, onClick }: { disabled: boolean; onClick: () => void }) => (
  <button
    type="button"
    className="h-10 flex-1 cursor-pointer rounded-9 bg-accent px-3 text-14 font-medium text-white disabled:cursor-default disabled:opacity-45 touch:h-auto touch:min-h-11"
    disabled={disabled}
    onClick={onClick}
  >
    Split
  </button>
);

/** The Size section's rows, beside the picture that picks the wall each one moves. */
export const SizeRows = ({ picture, children }: { picture: ReactNode; children: ReactNode }) => (
  <div className="flex items-start gap-3">
    <div className="flex flex-none flex-col">{children}</div>
    <div className="flex flex-none pt-1">{picture}</div>
  </div>
);

/** A note under a section's controls. */
export const Note = ({ children }: { children: ReactNode }) => <p className="mt-1.5 text-[12.5px] text-muted">{children}</p>;

/** Where a piece's name stands: the panel's title, the line under it, or a row of the pieces list. */
const PIECE_NAME = {
  title: "border-b-4 pb-px text-24 leading-none",
  line: "border-b-3 pb-0.5 text-15 leading-[1.1]",
  row: "border-b-3 pb-0.5 text-17 leading-[1.1]",
};

/** A piece's name underlined in its colour; with no `color`, grey, for a gap's. */
export const PieceName = ({ color, at, children }: { color?: string; at: keyof typeof PIECE_NAME; children: ReactNode }) => (
  <span className={cx("inline-block px-0.5 font-bold", PIECE_NAME[at], color ? "text-ink" : "border-line2 text-muted")} style={color ? { borderColor: color } : undefined}>
    {children}
  </span>
);

/** A row of the pieces list: the piece's name in its colour and its size, the one the section's switch picks. */
export function PieceRow({ name, color, size }: { name: string; color: string; size: readonly [string, string] }) {
  return (
    <div className="flex min-h-9 items-center gap-2 text-[13.5px]" data-piece={name}>
      <PieceName color={color} at="row">
        {name}
      </PieceName>
      <span className="ml-auto text-muted tabular-nums">{`${size[0]} × ${size[1]} mm`}</span>
    </div>
  );
}

/** `parts` with `sep` between them. */
export const joined = (parts: ReactNode[], sep: ReactNode) => parts.map((p, i) => <Fragment key={i}>{i > 0 && sep}{p}</Fragment>);
