import { useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import {
  dividerHeight,
  dividerRange,
  fittedNotch,
  moveDivider,
  segmentKey,
  setDividerHeight,
  seamNotchToStretches,
  setNotch,
  setStretchNotch,
  stretchNotchOn,
  stretchSpans,
  seamSpans,
  type Design,
  type GeneratedDivider,
  type GenerateResult,
  type NotchOverride,
  type Rect,
} from "../../../core/index.js";
import { sizeTexts } from "../../floorshape.js";
import { mm } from "../../format.js";
import { notchNote, typedNotch, type NotchField } from "../../notchnote.js";
import { joinAction, makeSeamAction, planActions, seamMergeActions, splitBy, splitSelection, stretchJoinAction } from "../../planactions.js";
import { derived, laidOf } from "../../plansession.js";
import { NOTCH_NAMES } from "../../properties.js";
import { sizeFail, type SizeAxis, type WallSide } from "../../resize.js";
import { CANT_BUILD, typedSize, wallStates } from "../../sizerows.js";
import { MAX_PARTS, MIN_PARTS, parseNum, planSplit, splitSpecOf } from "../../split.js";
import { useStore, type EditorState } from "../../store.js";
import { pieceOf, type Piece } from "../../tilebar.js";
import { ActionTray } from "../ActionTray/ActionTray.js";
import { cx } from "../../cx.js";
import { BUTTON_FRAME } from "../Button/Button.js";
import { DimField, Seg, SelectField } from "../Controls/Controls.js";
import { ErrorText } from "../ErrorText/ErrorText.js";
import { WallPicture } from "../WallPicture/WallPicture.js";
import { ControlRow, ErrLine, Note, PanelHead, PieceName, PieceRow, Section, SectionSeg, SizeRows, SplitAxis, SplitButton, joined, type Built } from "./Inspector.js";
import { useApp, useInspector } from "../../contexts.js";

/** What every panel of the Selection tab is drawn from. */
interface PanelProps {
  /** The design that built, and its result: the panels show it while the open design has problems. */
  good: Built;
  design: Design;
  onClear: () => void;
}

const UNKNOWN = "#ccc";
const colorOf = (good: Built, id: string) => derived(good.design, good.result).colors.get(id)?.solid ?? UNKNOWN;
/** The split as typed; the panel offers Equal and By size, so a ratio is split equally. */
const specOf = (split: EditorState["split"]) => splitSpecOf({ ...split, mode: split.mode === "mm" ? "mm" : "equal" });

/** A ref for an uncontrolled field that puts `shown` back in it once the typed text it refused is forgotten. */
function useShownAgain(refused: boolean, shown: string) {
  const input = useRef<HTMLInputElement | null>(null);
  useLayoutEffect(() => {
    const el = input.current;
    if (!refused && el && el.value !== shown) el.value = shown;
  }, [refused, shown]);
  return input;
}

const mmTitle = (text: ReactNode) => (
  <>
    {text}
    <small className="ml-1 text-13 font-medium text-muted">mm</small>
  </>
);

/** The Selection tab: a panel for what's selected on the plan, or the drawer and its pieces. */
export function SelectionTab() {
  const { store } = useInspector();
  const design = useStore(store, (s) => s.design);
  const good = useStore(store, (s) => s.good);
  const selection = useStore(store, (s) => s.selection);
  // A new panel, or the Design tab: the split button under the pointer may be gone without a pointerleave.
  useLayoutEffect(() => () => store.set({ hoverAxis: null }), [store, selection]);
  if (!design || !good) return <div />;
  const p: PanelProps = { good, design, onClear: () => store.set({ selection: null }) };
  const r = good.result;
  if (selection?.kind === "cell") {
    const c = r.layout.compartments.find((x) => x.id === selection.id);
    const raw = laidOf(good.design).compartments.find((x) => x.id === selection.id);
    if (c && raw) return <CompartmentPanel key={c.id} {...p} c={c} raw={raw} />;
  }
  if (selection?.kind === "divider") {
    const v = r.layout.dividers.find((x) => x.id === selection.id);
    if (v) return !v.seam ? <DividerPanel key={v.id} {...p} v={v} /> : v.seamMode === "on" || selection.stretch ? <SeamPanel key={`${v.id}:${selection.stretch?.join()}`} {...p} v={v} stretch={selection.stretch} /> : <AutoSeamPanel key={v.id} {...p} v={v} />;
  }
  if (selection?.kind === "forced") return <AutoSeamPanel {...p} v={null} />;
  if (selection?.kind === "gap") {
    const g = r.layout.gaps.find((x) => x.id === selection.id);
    if (g) return <GapPanel {...p} g={g} />;
  }
  return <DrawerPanel {...p} />;
}

/** The size of a piece its row shows: the one the Outer / Inner switch is on. */
function usePieceSize(): (pc: Piece) => Piece["size"] {
  const { store } = useInspector();
  const shown = useStore(store, (s) => s.pieceSize);
  return (pc) => (shown === "outer" ? pc.outer : pc.size);
}

/** Picks the size the pieces' rows show; one choice for the Piece section and the pieces list. */
function PieceSizeSwitch() {
  const { store } = useInspector();
  const shown = useStore(store, (s) => s.pieceSize);
  return (
    <Seg
      small
      label="Size shown"
      options={[
        { value: "outer", label: "Outer" },
        { value: "inner", label: "Inner" },
      ]}
      current={shown}
      onPick={(pieceSize) => store.set({ pieceSize })}
    />
  );
}

function DrawerPanel({ good }: PanelProps) {
  const d = good.design;
  const { pieces, colors } = derived(d, good.result);
  const sizeOf = usePieceSize();
  return (
    <div className="flex flex-col gap-3">
      <PanelHead kind="Drawer" title={mmTitle(`${mm(d.drawer.w)} × ${mm(d.drawer.d)}`)} sub="Tap a compartment, a wall, a seam or a gap." />
      <Section title="Pieces" action={<PieceSizeSwitch />}>
        <div className="flex flex-col">
          {pieces.map((pc) => (
            <PieceRow key={pc.id} name={pc.name} color={colors.get(pc.id)?.solid ?? UNKNOWN} size={sizeOf(pc)} />
          ))}
        </div>
      </Section>
    </div>
  );
}

/** The piece compartment `id` is in, as a row of the pieces list. */
function PieceOf({ good, id }: { good: Built; id: string }) {
  const pc = pieceOf(derived(good.design, good.result).pieces, id);
  const sizeOf = usePieceSize();
  return pc ? <PieceRow name={pc.name} color={colorOf(good, id)} size={sizeOf(pc)} /> : null;
}

const tileAt = (r: GenerateResult, x: number, y: number) =>
  r.tiles.find((t) => x >= t.footprint.x && x <= t.footprint.x + t.footprint.w && y >= t.footprint.y && y <= t.footprint.y + t.footprint.d)?.id;

/** The tile at (x, y) in its piece's colour, when the design prints in more than one. */
function tileTag(good: Built, x: number, y: number): ReactNode {
  const r = good.result;
  if (r.tiles.length < 2) return null;
  const id = tileAt(r, x, y);
  if (!id) return null;
  const piece = derived(good.design, r).pieces.find((pc) => pc.name === id.split(".")[0]);
  return <PieceName at="line" color={piece ? colorOf(good, piece.id) : UNKNOWN}>{id}</PieceName>;
}

function SeamPanel({ good, onClear, v, stretch, ...p }: PanelProps & { v: GeneratedDivider; stretch?: readonly string[] }) {
  const { api } = useInspector();
  const d = good.design;
  const laid = laidOf(d);
  const pieces = derived(d, good.result).pieces;
  const side = (k: 0 | 1) => {
    const segs = laid.segments.filter((x) => x.dividerId === v.id && (!stretch || stretch.includes(segmentKey(x.cells))));
    const byName = new Map<string, string | null>();
    for (const id of new Set(segs.map((x) => x.cells[k]))) {
      const empty = laid.compartments.some((c) => c.id === id && c.empty);
      const name = empty ? "Empty" : (pieceOf(pieces, id)?.name ?? "");
      if (!byName.has(name)) byName.set(name, empty ? null : id);
    }
    return joined(
      [...byName].map(([name, id]) =>
        id ? (
          <PieceName at="title" color={colorOf(good, id)}>
            {name}
          </PieceName>
        ) : (
          <PieceName at="title">{name}</PieceName>
        ),
      ),
      " · ",
    );
  };
  const acts = stretch ? [api.wire(stretchJoinAction(d, good.result, v, stretch))] : [api.wire(joinAction(d, good.result, v)), ...seamMergeActions(d, good.result, v).map(api.wire)];
  return (
    <div className="flex flex-col gap-3">
      <PanelHead
        kind="Seam"
        title={
          <>
            {side(0)}
            <span className="mx-2 font-normal text-line2">|</span>
            {side(1)}
          </>
        }
        sub="Two walls back to back"
        onClear={onClear}
      />
      <Section title="Pieces">
        <ActionTray actions={acts} />
      </Section>
      <NotchSection {...p} good={good} onClear={onClear} v={v} stretch={stretch} />
    </div>
  );
}

/** A divider's finger notch, or the stretch of a seam picked on it: none or at its centre. */
function NotchSection({ good, v, stretch }: PanelProps & { v: GeneratedDivider; stretch?: readonly string[] }) {
  const { store, api } = useInspector();
  const d = good.design;
  const segments = laidOf(d).segments;
  // A seam's own notch, set while it parted just two pieces, shows on each of its stretches until one changes it.
  const stored = stretch ? stretchNotchOn(d, stretch) : undefined;
  const override = stretch ? (stored ?? v.notch) : v.notch;
  const spans = stretch && !stored ? stretchSpans(stretch, segments) : [];
  const placed = stretch
    ? (v.notches.find((n) => n.on?.some((k) => stretch.includes(k))) ?? v.notches.find((n) => !n.on && spans.some((s) => n.along >= s.from && n.along <= s.to)))
    : v.notches.find((n) => !n.on);
  const en = placed?.notch;
  const note = override ? notchNote(v, segments, stretch, stretch ? (stored?.on ?? stretch) : undefined) : undefined;
  // A refused value lasts until the form is drawn again (`formKey`, bumped by Undo and Redo).
  const formKey = useStore(store, (s) => s.formKey);
  const [kept, keep] = useState<{ field: NotchField; raw: string; text: string; at: number } | null>(null);
  const typed = kept?.at === formKey ? kept : null;
  const setTyped = (t: { field: NotchField; raw: string; text: string } | null) => keep(t && { ...t, at: store.get().formKey });
  /** Unforced, a notch that can't be built is refused and the design left as it was. */
  const put = (notch: NotchOverride | undefined, force = true) => {
    const { design } = store.get();
    if (!design) return false;
    if (!stretch) return api.editLayout(setNotch(design.layout, v.id, notch), force);
    const all = (derived(d, good.result).taps.get(v.id) ?? []).flatMap((t) => (t.stretch ? [t.stretch] : []));
    return api.editDesign((now) => setStretchNotch(seamNotchToStretches(now, v.id, all), stretch, notch), force);
  };
  /** A new notch on `v` in `at`: Design's, narrowed to fit a divider (or stretch) too short for it. */
  const added = (at: Design): NotchOverride => {
    const laid = laidOf(at);
    const box = laid.dividers.find((x) => x.id === v.id);
    if (!box) return {};
    const spans = stretch ? stretchSpans(stretch, laid.segments) : v.seam ? seamSpans(v.id, laid.segments) : [];
    if ((stretch || v.seam) && !spans.length) return {};
    const length = spans.length ? Math.min(...spans.map((s) => s.to - s.from)) : box.axis === "x" ? box.d : box.w;
    return fittedNotch(at, dividerHeight(at, box.height), length);
  };
  const pick = (x: "none" | "centre") => {
    setTyped(null);
    if (x === "centre" && override) return;
    put(x === "centre" ? added(store.get().design ?? d) : undefined);
  };
  const type = (field: NotchField) => (raw: string) => {
    if (!override) return;
    const out = typedNotch(override, d.defaultNotch, field, raw);
    if ("error" in out) return setTyped({ field, raw, text: out.error });
    if (!put(out.notch, false)) return setTyped({ field, raw, text: "That notch can't be built on this divider." });
    setTyped(null);
  };
  const escape = (f: NotchField, shown: string) => (el: HTMLInputElement) => {
    const refused = typed?.field === f;
    if (!refused && el.value === shown) return false;
    el.value = shown;
    if (refused) setTyped(null);
  };
  const width = override?.width ?? d.defaultNotch.width;
  const depth = (override?.depthRatio ?? d.defaultNotch.depthRatio) * 100;
  // A width fitted to a short divider is Design's notch there, so it is not this divider's own.
  const fit = added(d);
  const own = !!override && (Object.keys(override).length !== Object.keys(fit).length || Object.entries(fit).some(([k, x]) => override[k as keyof NotchOverride] !== x));
  const useDesign = () => {
    setTyped(null);
    put(added(store.get().design ?? d));
  };
  const field = (f: NotchField, prefix: string, label: string, unit: string, shown: string) => (
    <DimField
      // A new key draws the field again from `shown` once the value it refused is dropped.
      key={`${f}:${shown}:${typed?.field === f ? "typed" : ""}`}
      className="w-26.25 flex-none"
      prefix={prefix}
      unit={unit}
      label={label}
      field={`notch.${f}`}
      defaultValue={typed?.field === f ? typed.raw : shown}
      placeholder={f === "width" ? mm(d.defaultNotch.width) : mm(d.defaultNotch.depthRatio * 100)}
      err={typed?.field === f}
      strong={override?.[f] !== undefined}
      title={override?.[f] !== undefined ? `Design: ${f === "width" ? `${mm(d.defaultNotch.width)} mm` : `${mm(d.defaultNotch.depthRatio * 100)} %`}` : undefined}
      onCommit={type(f)}
      onEscape={escape(f, shown)}
    />
  );
  return (
    <Section title="Finger notch">
      <SectionSeg
        options={[
          { value: "none", label: "None" },
          { value: "centre", label: "Centre" },
        ]}
        current={override ? "centre" : "none"}
        onPick={pick}
      />
      {override && (
        <ControlRow>
          {field("width", "W", "Notch width", "mm", mm(width))}
          {field("depthRatio", "D", "Notch depth", "%", mm(depth))}
          {own && (
            <button type="button" className={cx(BUTTON_FRAME, "h-10 rounded-9 bg-soft px-3 text-13 font-medium hover:bg-soft2")} title={`Back to Design: ${mm(d.defaultNotch.width)} mm × ${mm(d.defaultNotch.depthRatio * 100)} %`} onClick={useDesign}>
              Reset
            </button>
          )}
        </ControlRow>
      )}
      <ErrLine text={typed?.text} />
      {en && (
        <Note>
          <b>{NOTCH_NAMES[en.shape]}</b>
          {`, R ${mm(en.lip)} · ${override?.shape !== undefined || override?.lip !== undefined ? "this divider's own" : "set in Design"}`}
        </Note>
      )}
      {note && <Note>{note}</Note>}
    </Section>
  );
}

function AutoSeamPanel({ v, ...p }: PanelProps & { v: GeneratedDivider | null }) {
  const { good } = p;
  const { store, api } = useInspector();
  const selection = useStore(store, (s) => s.selection);
  const { design: d, result: r } = good;
  return (
    <div className="flex flex-col gap-3">
      <PanelHead kind="Auto seam" title={v ? (v.axis === "x" ? "Front to back" : "Left to right") : "Through a floor"} sub="Over the print bed, so the piece prints in tiles." onClear={p.onClear} />
      {v && (
        <Section title="Pieces">
          <ActionTray actions={[api.wire(joinAction(d, r, v)), ...seamMergeActions(d, r, v).map(api.wire)]} />
        </Section>
      )}
      <Section title="Seam">
        <ActionTray actions={[api.wire(makeSeamAction(d, r, v, selection))]} />
        <Note>It becomes a normal seam.</Note>
      </Section>
      {v && <NotchSection {...p} v={v} />}
    </div>
  );
}

function GapPanel({ good, onClear, g }: PanelProps & { g: Rect & { id: string } }) {
  const { api } = useInspector();
  return (
    <div className="flex flex-col gap-3">
      <PanelHead kind="Empty gap" title={mmTitle(`${mm(g.w)} × ${mm(g.d)}`)} sub="Not printed" onClear={onClear} />
      <Section title="Fill">
        <ActionTray actions={planActions(good.design, good.result, { kind: "gap", id: g.id }).map(api.wire)} />
      </Section>
    </div>
  );
}

function CompartmentPanel({ c, raw, ...p }: PanelProps & { c: Rect & { id: string }; raw: Rect }) {
  const { design: d, good } = p;
  const { store, api } = useInspector();
  const split = useStore(store, (s) => s.split);
  const plan = planSplit(split.axis === "x" ? raw.w : raw.d, d.wall, specOf(split));
  const typed = (patch: Partial<EditorState["split"]>) => store.set((s) => ({ split: { ...s.split, ...patch } }));
  const doSplit = () => {
    const { design, result: before, split } = store.get();
    if (!design) return;
    const next = splitBy(design, c.id, split.axis, specOf(split), raw).next();
    if (!next) return;
    store.batch(() => {
      if (api.editLayout(next)) store.set({ selection: splitSelection(before, store.get().result) });
    });
  };
  const step = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    const n = Math.round(parseNum(store.get().split.n));
    typed({ n: String(Math.min(MAX_PARTS, Math.max(MIN_PARTS, Number.isFinite(n) ? n + (e.key === "ArrowUp" ? 1 : -1) : MIN_PARTS))) });
  };

  let controls: ReactNode;
  if (split.mode === "mm") {
    const [a, b] = split.axis === "x" ? ["L", "R"] : ["F", "B"];
    const [na, nb] = split.axis === "x" ? ["Left part", "Right part"] : ["Front part", "Back part"];
    const other = plan.error ? "" : mm(split.fromEnd ? plan.parts[0] : plan.parts[1]);
    controls = (
      <>
        <DimField
          className="w-24 flex-none"
          prefix={a}
          unit="mm"
          label={na}
          value={split.fromEnd ? other : split.mm}
          placeholder="—"
          err={!split.fromEnd && !!plan.error}
          onInput={(mm) => typed({ mm, fromEnd: false })}
        />
        <DimField
          className="w-24 flex-none"
          prefix={b}
          unit="mm"
          label={nb}
          value={split.fromEnd ? split.mm : other}
          placeholder="—"
          err={split.fromEnd && !!plan.error}
          onInput={(mm) => typed({ mm, fromEnd: true })}
        />
      </>
    );
  } else {
    controls = (
      <DimField
        className="w-42 flex-none"
        prefix="÷"
        label="Parts"
        value={split.n}
        readout={plan.error ? "" : mm(plan.parts[0])}
        err={!!plan.error}
        onInput={(n) => typed({ n })}
        onKeyDown={step}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <PanelHead kind="Compartment" title={mmTitle(sizeTexts([c]).join(" × "))} sub={tileTag(good, c.x + c.w / 2, c.y + c.d / 2)} onClear={p.onClear} />
      <SizeSection {...p} id={c.id} raw={raw} />
      <Section title="Split">
        <SplitAxis axis={split.axis} onPick={(axis) => typed({ axis })} onHover={(hoverAxis) => store.set({ hoverAxis })} />
        <ControlRow>
          <SelectField
            label="Split method"
            options={[
              { value: "equal", label: "Equal" },
              { value: "mm", label: "By size" },
            ]}
            current={split.mode === "mm" ? "mm" : "equal"}
            onPick={(mode) => typed({ mode })}
          />
        </ControlRow>
        <ControlRow>
          {controls}
          <SplitButton disabled={!!plan.error} onClick={doSplit} />
        </ControlRow>
        <ErrLine text={plan.error ?? ""} />
      </Section>
      <Section title="Piece" action={<PieceSizeSwitch />}>
        <PieceOf good={good} id={c.id} />
      </Section>
    </div>
  );
}

/** The compartment's width and depth, and the picture that picks the wall each one moves. */
function SizeSection({ good, id, raw }: PanelProps & { id: string; raw: Rect }) {
  const { store, api } = useInspector();
  const selection = useStore(store, (s) => s.selection);
  const wallPick = useStore(store, (s) => s.wallPick);
  const dragging = useStore(store, (s) => s.dragging);
  const sizeError = useStore(store, (s) => s.sizeError);
  const rows = api.sizeRows(good, selection, wallPick, dragging);
  if (!rows.length) return null;
  const erring = !!sizeError?.text && sizeError.id === id && rows.some((r) => r.axis === sizeError.axis);
  const d = good.design;
  const pick = (key: string) =>
    store.set((s) => ({
      wallPick: { ...s.wallPick, [`${id}:${key[0]}`]: Number(key[1]) as WallSide },
      sizeError: s.sizeError?.id === id && s.sizeError.axis === key[0] ? null : s.sizeError,
    }));
  return (
    <Section title="Size">
      <SizeRows picture={<WallPicture input={{ fill: derived(d, good.result).colors.get(id)?.tint ?? "#fff", walls: wallStates(d, id, rows) }} onPick={pick} />}>
        {rows.map((row) => (
          <SizeRow key={`${row.axis}:${mm(row.size)}`} id={id} raw={raw} row={row} />
        ))}
        {/* An error line's room, kept while none shows: a size refused on blur, as Split is pressed, mustn't move Split down from under the press (#478). */}
        {!erring && (
          <ErrorText className="invisible -mt-1.5 mb-1" aria-hidden>
            &nbsp;
          </ErrorText>
        )}
      </SizeRows>
    </Section>
  );
}

/** A size row's field: the size the compartment has, or the one typed that it refused, and why. */
function SizeRow({ id, raw, row }: { id: string; raw: Rect; row: SizeAxis }) {
  const { store, api } = useInspector();
  const { toast } = useApp();
  const sizeError = useStore(store, (s) => s.sizeError);
  const typed = sizeError?.id === id && sizeError.axis === row.axis ? sizeError : null;
  const width = row.axis === "x";
  const shown = mm(row.size);
  const before = width ? raw.w : raw.d;
  const shrunk = Math.abs(before - row.size) > 1e-6;
  const fit = (el: HTMLInputElement) => (el.style.width = `${Math.max(2, el.value.length) + 0.5}ch`);
  const value = typed?.raw ?? shown;
  const input = useShownAgain(!!typed, shown);
  const commit = (rawText: string) => {
    const { design, good } = store.get();
    if (!design || !good) return;
    const base = good.design;
    const out = typedSize(base, row, id, rawText, (ids, side) => api.pieceWall(base, ids, side));
    const fail = "fail" in out ? out.fail : api.editLayout(out.layout, false) ? null : sizeFail("range", CANT_BUILD);
    if (!fail) return;
    store.set({ sizeError: { id, axis: row.axis, raw: rawText, text: fail.text } });
    if (fail.toast) toast(fail.toast, "err");
  };
  const escape = (el: HTMLInputElement) => {
    if (!typed && el.value === shown) return false;
    el.value = shown;
    if (shrunk) fit(el);
    const now = store.get().sizeError;
    if (now?.id === id && now.axis === row.axis) store.set({ sizeError: null });
  };
  return (
    <>
      <ControlRow>
        <DimField
          className="w-32 flex-none"
          prefix={width ? "W" : "D"}
          unit="mm"
          label={width ? "Width" : "Depth"}
          defaultValue={value}
          err={!!typed}
          title={shrunk ? `${mm(before)} mm before the seam wall` : undefined}
          fitted={shrunk}
          inputStyle={shrunk ? { width: `${Math.max(2, value.length) + 0.5}ch` } : undefined}
          onInput={shrunk ? (_, el) => fit(el) : undefined}
          onCommit={commit}
          onEscape={escape}
          inputRef={input}
        />
      </ControlRow>
      <ErrLine text={typed?.text} />
    </>
  );
}

function DividerPanel({ v, ...p }: PanelProps & { v: GeneratedDivider }) {
  const { good, design: d } = p;
  const { store, api } = useInspector();
  const posError = useStore(store, (s) => s.posError);
  const selection = useStore(store, (s) => s.selection);
  const dragging = useStore(store, (s) => s.dragging);
  const vertical = v.axis === "x";
  const typedPos = posError?.id === v.id ? posError : null;
  const posInput = useShownAgain(!!typedPos, mm(v.u));
  const move = (raw: string) => {
    const { design } = store.get();
    if (!design) return;
    const n = parseNum(raw);
    if (Number.isFinite(n) && api.editLayout(moveDivider(design.layout, v.id, { mm: n }), false)) return;
    const now = store.get().good ?? good;
    const range = dividerRange(now.design.layout, now.result.layout.dividers, v.id);
    const text = !range ? "Between its neighbours." : `Between ${mm(range.min)} and ${mm(range.max)} mm.`;
    store.set({ posError: { id: v.id, raw, text } });
  };

  const full = dividerHeight(d, undefined);
  const low = Math.max(Math.round((full / 2) * 10) / 10, Math.round((d.floor + 1) * 10) / 10);
  const heightNow = v.height === undefined ? "full" : Math.abs(v.height - low) < 0.05 ? "low" : "custom";
  const setHeight = (x: string) => {
    const { design } = store.get();
    if (design) api.editLayout(setDividerHeight(design.layout, v.id, x === "full" ? undefined : low));
  };
  const tag = tileTag(good, v.x + v.w / 2, v.y + v.d / 2);
  return (
    <div className="flex flex-col gap-3">
      <PanelHead
        kind="Divider"
        title={mmTitle(mm(vertical ? v.d : v.w))}
        sub={
          <>
            {tag}
            {tag && " · "}
            {vertical ? "Front to back" : "Left to right"}
          </>
        }
        onClear={p.onClear}
      />
      <Section title="Position">
        <ControlRow>
          <DimField
            key={mm(v.u)}
            className="w-46 flex-none"
            prefix={vertical ? "X" : "Y"}
            label={vertical ? "Position from the left" : "Position from the front"}
            unit="mm"
            defaultValue={typedPos?.raw ?? mm(v.u)}
            err={!!typedPos}
            onCommit={move}
            inputRef={posInput}
          />
        </ControlRow>
        <ErrLine text={typedPos?.text} />
      </Section>
      <Section title="Height">
        <SectionSeg
          options={[
            { value: "full", label: `Full · ${mm(full)} mm` },
            { value: "low", label: `Low · ${mm(low)} mm` },
          ]}
          current={heightNow}
          onPick={setHeight}
        />
        {heightNow === "custom" && <Note>{`Custom · ${mm(v.height!)} mm`}</Note>}
      </Section>
      <NotchSection {...p} v={v} />
      <Section title="Divider">
        <ActionTray actions={api.dividerActions(good, v, selection, dragging)} />
      </Section>
    </div>
  );
}
