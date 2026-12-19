import { useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import {
  dividerHeight,
  dividerRange,
  fittedNotch,
  moveDivider,
  segmentKey,
  setDividerHeight,
  setNotch,
  setStretchNotch,
  stretchNotchOn,
  stretchSpans,
  seamSpans,
  type Axis,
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
import { pieceOf } from "../../tilebar.js";
import { cx } from "../../cx.js";
import { ActionTray } from "../ActionTray/ActionTray.js";
import { DimField, SelectField } from "../ui/Dim.js";
import { GlyphSeg, Seg } from "../ui/Seg.js";
import { WallPicture } from "../WallPicture/WallPicture.js";
import { EmptyName, ErrLine, PanelHead, PieceName, PieceRow, Section, joined, type Built, type InspectorProps } from "./Inspector.js";

/** What every panel of the Selection tab is drawn from. */
interface PanelProps extends InspectorProps {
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

/** A panel: its head, then its sections. */
const PANEL = "flex flex-col gap-12";
/** A row of fields and buttons in a section. */
const ROW = "flex min-h-48 items-center gap-6";
/** A section's own buttons, under its title. */
const SECTION_SEG = "mt-2 mb-6";

const mmTitle = (text: ReactNode) => (
  <>
    {text}
    <small className="ml-4 text-13 font-medium text-muted">mm</small>
  </>
);

/** The Selection tab: a panel for what's selected on the plan, or the drawer and its pieces. */
export function SelectionTab({ store, api }: InspectorProps) {
  const design = useStore(store, (s) => s.design);
  const good = useStore(store, (s) => s.good);
  const selection = useStore(store, (s) => s.selection);
  if (!design || !good) return <div />;
  const p: PanelProps = { store, api, good, design, onClear: () => store.set({ selection: null }) };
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

function DrawerPanel({ good }: PanelProps) {
  const d = good.design;
  const { pieces, colors } = derived(d, good.result);
  return (
    <div className={PANEL}>
      <PanelHead kind="Drawer" title={mmTitle(`${mm(d.drawer.w)} × ${mm(d.drawer.d)}`)} sub="Tap a compartment, a wall, a seam or a gap." />
      <Section title="Pieces">
        <div className="flex flex-col">
          {pieces.map((pc) => (
            <PieceRow key={pc.id} name={pc.name} color={colors.get(pc.id)?.solid ?? UNKNOWN} size={pc.size} />
          ))}
        </div>
      </Section>
    </div>
  );
}

/** The piece compartment `id` is in, as a row of the pieces list. */
function PieceOf({ good, id }: { good: Built; id: string }) {
  const pc = pieceOf(derived(good.design, good.result).pieces, id);
  return pc ? <PieceRow name={pc.name} color={colorOf(good, id)} size={pc.size} /> : null;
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
  return <PieceName color={piece ? colorOf(good, piece.id) : UNKNOWN}>{id}</PieceName>;
}

function SeamPanel({ good, api, onClear, v, stretch, ...p }: PanelProps & { v: GeneratedDivider; stretch?: readonly string[] }) {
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
          <PieceName color={colorOf(good, id)}>{name}</PieceName>
        ) : (
          <EmptyName>{name}</EmptyName>
        ),
      ),
      " · ",
    );
  };
  const acts = stretch ? [api.wire(stretchJoinAction(d, good.result, v, stretch))] : [api.wire(joinAction(d, good.result, v)), ...seamMergeActions(d, good.result, v).map(api.wire)];
  return (
    <div className={PANEL}>
      <PanelHead
        kind="Seam"
        title={
          <>
            {side(0)}
            <span className="mx-8 font-normal text-line2">|</span>
            {side(1)}
          </>
        }
        sub="Two walls back to back"
        onClear={onClear}
      />
      <Section title="Pieces">
        <ActionTray actions={acts} />
      </Section>
      <NotchSection {...p} good={good} api={api} onClear={onClear} v={v} stretch={stretch} />
    </div>
  );
}

/** A divider's finger notch, or the stretch of a seam picked on it: none or at its centre. */
function NotchSection({ store, api, good, v, stretch }: PanelProps & { v: GeneratedDivider; stretch?: readonly string[] }) {
  const d = good.design;
  const placed = stretch ? v.notches.find((n) => n.on?.some((k) => stretch.includes(k))) : v.notches.find((n) => !n.on);
  const override = stretch ? stretchNotchOn(d, stretch) : v.notch;
  const en = placed?.notch;
  const note = override ? notchNote(v, laidOf(d).segments, stretch, stretch ? stretchNotchOn(d, stretch)?.on : undefined) : undefined;
  const [typed, setTyped] = useState<{ field: NotchField; raw: string; text: string } | null>(null);
  /** Unforced, a notch that can't be built is refused and the design left as it was. */
  const put = (notch: NotchOverride | undefined, force = true) => {
    const { design } = store.get();
    if (!design) return false;
    if (!stretch) return api.editLayout(setNotch(design.layout, v.id, notch), force);
    return api.editDesign((now) => setStretchNotch(now, stretch, notch), force);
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
  const escape = (shown: string) => (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    e.currentTarget.value = shown;
    setTyped(null);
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
      className="w-105 flex-none"
      prefix={prefix}
      unit={unit}
      label={label}
      field={`notch.${f}`}
      defaultValue={typed?.field === f ? typed.raw : shown}
      placeholder={f === "width" ? mm(d.defaultNotch.width) : mm(d.defaultNotch.depthRatio * 100)}
      err={typed?.field === f}
      own={override?.[f] !== undefined}
      title={override?.[f] !== undefined ? `Design: ${f === "width" ? `${mm(d.defaultNotch.width)} mm` : `${mm(d.defaultNotch.depthRatio * 100)} %`}` : undefined}
      onCommit={type(f)}
      onKeyDown={escape(shown)}
    />
  );
  return (
    <Section title="Finger notch">
      <Seg
        options={[
          { value: "none", label: "None" },
          { value: "centre", label: "Centre" },
        ]}
        current={override ? "centre" : "none"}
        size="tall"
        className={SECTION_SEG}
        onPick={pick}
      />
      {override && (
        <div className={ROW}>
          {field("width", "W", "Notch width", "mm", mm(width))}
          {field("depthRatio", "D", "Notch depth", "%", mm(depth))}
          {own && (
            <button type="button" className="inline-flex items-center justify-center gap-8 h-40 cursor-pointer rounded-9 border-0 bg-soft px-12 text-13 font-medium whitespace-nowrap text-ink hover:bg-line-soft touch:h-auto touch:min-h-44" title={`Back to Design: ${mm(d.defaultNotch.width)} mm × ${mm(d.defaultNotch.depthRatio * 100)} %`} onClick={useDesign}>
              Reset
            </button>
          )}
        </div>
      )}
      <ErrLine text={typed?.text} />
      {en && (
        <p className="mt-6 text-[12.5px] text-muted">
          <b>{NOTCH_NAMES[en.shape]}</b>
          {`, R ${mm(en.lip)} · ${override?.shape !== undefined || override?.lip !== undefined ? "this divider's own" : "set in Design"}`}
        </p>
      )}
      {note && <p className="mt-6 text-[12.5px] text-muted">{note}</p>}
    </Section>
  );
}

function AutoSeamPanel({ v, ...p }: PanelProps & { v: GeneratedDivider | null }) {
  const { good, api } = p;
  const selection = useStore(p.store, (s) => s.selection);
  const { design: d, result: r } = good;
  return (
    <div className={PANEL}>
      <PanelHead kind="Auto seam" title={v ? (v.axis === "x" ? "Front to back" : "Left to right") : "Through a floor"} sub="Over the print bed, so the piece prints in tiles." onClear={p.onClear} />
      {v && (
        <Section title="Pieces">
          <ActionTray actions={[api.wire(joinAction(d, r, v)), ...seamMergeActions(d, r, v).map(api.wire)]} />
        </Section>
      )}
      <Section title="Seam">
        <ActionTray actions={[api.wire(makeSeamAction(d, r, v, selection))]} />
        <p className="mt-6 text-[12.5px] text-muted">It becomes a normal seam.</p>
      </Section>
      {v && <NotchSection {...p} v={v} />}
    </div>
  );
}

function GapPanel({ good, api, onClear, g }: PanelProps & { g: Rect & { id: string } }) {
  return (
    <div className={PANEL}>
      <PanelHead kind="Empty gap" title={mmTitle(`${mm(g.w)} × ${mm(g.d)}`)} sub="Not printed" onClear={onClear} />
      <Section title="Fill">
        <ActionTray actions={planActions(good.design, good.result, { kind: "gap", id: g.id }).map(api.wire)} />
      </Section>
    </div>
  );
}

function CompartmentPanel({ c, raw, ...p }: PanelProps & { c: Rect & { id: string }; raw: Rect }) {
  const { store, api, design: d, good } = p;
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
          className="w-96 flex-none"
          prefix={a}
          unit="mm"
          label={na}
          value={split.fromEnd ? other : split.mm}
          placeholder="—"
          err={!split.fromEnd && !!plan.error}
          onInput={(mm) => typed({ mm, fromEnd: false })}
        />
        <DimField
          className="w-96 flex-none"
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
        className="w-168 flex-none"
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
    <div className={PANEL}>
      <PanelHead kind="Compartment" title={mmTitle(sizeTexts([c]).join(" × "))} sub={tileTag(good, c.x + c.w / 2, c.y + c.d / 2)} onClear={p.onClear} />
      <SizeSection {...p} id={c.id} raw={raw} />
      <Section title="Split">
        <div className="pt-4 pb-2 last:pb-8">
          <GlyphSeg
            options={[
              { value: "x", label: "Columns", glyph: "cols" },
              { value: "y", label: "Rows", glyph: "rows" },
            ]}
            current={split.axis}
            onPick={(axis: Axis) => typed({ axis })}
            onHover={(hoverAxis) => store.set({ hoverAxis })}
          />
        </div>
        <div className={ROW}>
          <SelectField
            label="Split method"
            options={[
              { value: "equal", label: "Equal" },
              { value: "mm", label: "By size" },
            ]}
            current={split.mode === "mm" ? "mm" : "equal"}
            onPick={(mode) => typed({ mode })}
          />
        </div>
        <div className={ROW}>
          {controls}
          <button type="button" className="h-40 flex-1 cursor-pointer rounded-9 border-0 bg-accent px-12 text-14 font-medium text-white disabled:cursor-default disabled:opacity-45 touch:h-auto touch:min-h-44" disabled={!!plan.error} onClick={doSplit}>
            Split
          </button>
        </div>
        <ErrLine text={plan.error ?? ""} />
      </Section>
      <Section title="Piece">
        <PieceOf good={good} id={c.id} />
      </Section>
    </div>
  );
}

/** The compartment's width and depth, and the picture that picks the wall each one moves. */
function SizeSection({ store, api, good, id, raw }: PanelProps & { id: string; raw: Rect }) {
  const selection = useStore(store, (s) => s.selection);
  const wallPick = useStore(store, (s) => s.wallPick);
  const dragging = useStore(store, (s) => s.dragging);
  const rows = api.sizeRows(good, selection, wallPick, dragging);
  if (!rows.length) return null;
  const d = good.design;
  const pick = (key: string) =>
    store.set((s) => ({
      wallPick: { ...s.wallPick, [`${id}:${key[0]}`]: Number(key[1]) as WallSide },
      sizeError: s.sizeError?.id === id && s.sizeError.axis === key[0] ? null : s.sizeError,
    }));
  return (
    <Section title="Size">
      <div className="flex items-start gap-12">
        <div className="flex flex-none flex-col">
          {rows.map((row) => (
            <SizeRow key={`${row.axis}:${mm(row.size)}`} store={store} api={api} id={id} raw={raw} row={row} />
          ))}
        </div>
        <div className="flex flex-none pt-4">
          <WallPicture input={{ fill: derived(d, good.result).colors.get(id)?.tint ?? "#fff", walls: wallStates(d, id, rows) }} onPick={pick} />
        </div>
      </div>
    </Section>
  );
}

/** A size row's field: the size the compartment has, or the one typed that it refused, and why. */
function SizeRow({ store, api, id, raw, row }: InspectorProps & { id: string; raw: Rect; row: SizeAxis }) {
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
    if (fail.toast) api.toast(fail.toast, "err");
  };
  const escape = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Escape") return;
    const el = e.currentTarget;
    el.value = shown;
    if (shrunk) fit(el);
    const now = store.get().sizeError;
    if (now?.id === id && now.axis === row.axis) store.set({ sizeError: null });
  };
  return (
    <>
      <div className={ROW}>
        <DimField
          // A shrunk size's unit sits at the field's end, after its narrowed input.
          className={cx("w-128 flex-none", shrunk && "[&_input+span]:ml-auto")}
          prefix={width ? "W" : "D"}
          unit="mm"
          label={width ? "Width" : "Depth"}
          defaultValue={value}
          err={!!typed}
          title={shrunk ? `${mm(before)} mm before the seam wall` : undefined}
          narrow={shrunk}
          inputStyle={shrunk ? { width: `${Math.max(2, value.length) + 0.5}ch` } : undefined}
          onInput={shrunk ? (_, el) => fit(el) : undefined}
          onCommit={commit}
          onKeyDown={escape}
          inputRef={input}
        />
      </div>
      <ErrLine text={typed?.text} />
    </>
  );
}

function DividerPanel({ v, ...p }: PanelProps & { v: GeneratedDivider }) {
  const { store, api, good, design: d } = p;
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
    <div className={PANEL}>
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
        <div className={ROW}>
          <DimField
            key={mm(v.u)}
            className="w-184 flex-none"
            prefix={vertical ? "X" : "Y"}
            label={vertical ? "Position from the left" : "Position from the front"}
            unit="mm"
            defaultValue={typedPos?.raw ?? mm(v.u)}
            err={!!typedPos}
            onCommit={move}
            inputRef={posInput}
          />
        </div>
        <ErrLine text={typedPos?.text} />
      </Section>
      <Section title="Height">
        <Seg
          options={[
            { value: "full", label: `Full · ${mm(full)} mm` },
            { value: "low", label: `Low · ${mm(low)} mm` },
          ]}
          current={heightNow}
          size="tall"
          className={SECTION_SEG}
          onPick={setHeight}
        />
        {heightNow === "custom" && <p className="mt-6 text-[12.5px] text-muted">{`Custom · ${mm(v.height!)} mm`}</p>}
      </Section>
      <NotchSection {...p} v={v} />
      <Section title="Divider">
        <ActionTray actions={api.dividerActions(good, v, selection, dragging)} />
      </Section>
    </div>
  );
}
