import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { cx } from "../../cx.js";
import { useEscape } from "../../escape.js";
import { glyphMarkup, type GlyphName } from "../../glyphs.js";
import { pictureMarkup, type PictureName } from "../../pictures.js";
import { Icon } from "../Icon/Icon.js";

/**
 * Buttons, one of them on. `tabs` is the look of a panel's tabs, shorter on a lighter track;
 * `small` is the switch in a section's header, named by `label`.
 * `className` places the group (its margins); its look is set here.
 */
export function Seg<T extends string>({
  options,
  current,
  onPick,
  tabs = false,
  small = false,
  label,
  className,
}: {
  options: { value: T; label: ReactNode }[];
  current: T;
  onPick: (v: T) => void;
  tabs?: boolean;
  small?: boolean;
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cx("flex", small ? "gap-0.5 rounded-6 bg-soft p-0.5" : "gap-0.75 p-0.75", !small && (tabs ? "h-10 rounded-8 bg-soft touch:h-auto" : "rounded-9 bg-track"), className)}
      role="group"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={cx(
            "inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 font-medium whitespace-nowrap touch:h-auto touch:min-h-11",
            small ? "h-5.5 rounded-4 px-2.25 text-12" : "px-2 text-13",
            !small && (tabs ? "h-8.5 rounded-6" : "h-10 rounded-7"),
            o.value === current ? "bg-white text-ink shadow-key" : "text-muted2",
          )}
          aria-pressed={o.value === current}
          onClick={() => onPick(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** What groups of buttons with a picture share: the track, a button, and a button that's on. */
const PICKER = "flex gap-0.75 rounded-8 bg-soft p-0.75";
const PICKER_BUTTON = "flex cursor-pointer items-center justify-center rounded-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
const PICKER_ON = "bg-white text-accent-ink shadow-key";

/** A glyph of `glyphs.ts`, drawn on or off: its `currentColor` is the accent when on, grey when not. */
export function Glyph({ name, on }: { name: GlyphName; on: boolean }) {
  return (
    <svg
      width={24}
      height={17}
      viewBox="0 0 64 44"
      className={cx("flex-none", on ? "text-accent" : "text-subtle")}
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: glyphMarkup(name, on) }}
    />
  );
}

/** A picture of `pictures.ts`. */
export function Picture({ name, width = 48, height = 36 }: { name: PictureName; width?: number; height?: number }) {
  return <svg width={width} height={height} viewBox="0 0 48 36" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pictureMarkup(name) }} />;
}

/**
 * Buttons with a glyph each, one of them on; `onHover` hears the one under the pointer. They share
 * the group's width; with `fit` each is as wide as its words, and they wrap on phones.
 */
export function GlyphSeg<T extends string>({
  options,
  current,
  onPick,
  onHover,
  fit = false,
}: {
  options: { value: T; label: string; glyph: GlyphName }[];
  current: T;
  onPick: (v: T) => void;
  onHover?: (v: T | null) => void;
  fit?: boolean;
}) {
  return (
    <div className={cx(PICKER, fit && "max-[599.98px]:flex-wrap")} role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={cx(
            PICKER_BUTTON,
            "h-7.5 gap-1.5 touch:h-auto touch:min-h-11",
            fit ? "px-3" : "min-w-0 flex-1 px-2",
            o.value === current ? PICKER_ON : "text-muted2",
          )}
          aria-pressed={o.value === current}
          onClick={() => onPick(o.value)}
          onPointerEnter={onHover && (() => onHover(o.value))}
          onPointerLeave={onHover && (() => onHover(null))}
        >
          <Glyph name={o.glyph} on={o.value === current} />
          <span className="text-12 font-medium">{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Buttons with a picture over a label, each on or off by itself. */
export function PictureToggles({ options }: { options: { label: string; picture: ReactNode; on: boolean; onToggle: (on: boolean) => void }[] }) {
  return (
    <div className={PICKER} role="group">
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          className={cx(PICKER_BUTTON, "h-14.5 min-w-0 flex-1 flex-col gap-0.75", o.on ? cx(PICKER_ON, "[&_svg]:text-accent") : "bg-white text-muted2 [&_svg]:text-faint3")}
          aria-pressed={o.on}
          onClick={() => o.onToggle(!o.on)}
        >
          {o.picture}
          <span className={cx("text-11", o.on ? "font-semibold" : "font-medium")}>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The box of a text field and of a select field. */
const FIELD = "flex h-10 min-w-0 items-center gap-2 rounded-7 px-2.5 touch:h-auto touch:min-h-11";
const FIELD_OK = "bg-soft hover:bg-soft-hover focus-within:inset-ring focus-within:inset-ring-accent";
const FIELD_ERR = "bg-warn-bg2 inset-ring inset-ring-warn focus-within:inset-ring-2";

/**
 * A text field with a prefix, a unit and a readout. Give `value` to
 * control it, or `defaultValue` (and a `key` to draw it again). `onInput` hears each keystroke,
 * `onCommit` the field's `change` (Enter, or leaving it changed). `className` is its width. `strong` shows a
 * value set here over the design's, `large` a design's name, and `fitted` an input as wide as its text
 * (`inputStyle`), with a dotted line under it.
 */
export function DimField({
  prefix,
  unit,
  label,
  value,
  defaultValue,
  placeholder = "",
  numeric = true,
  readout,
  onInput,
  onCommit,
  onEscape,
  onKeyDown,
  className,
  err = false,
  field,
  title,
  strong = false,
  large = false,
  fitted = false,
  inputStyle,
  inputRef,
}: {
  prefix?: string;
  unit?: string;
  label: string;
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  numeric?: boolean;
  readout?: string;
  onInput?: (raw: string, input: HTMLInputElement) => void;
  onCommit?: (raw: string) => void;
  /** Esc in the field: drops what is typed, or returns false when there is nothing to drop. */
  onEscape?: (input: HTMLInputElement) => void | false;
  onKeyDown?: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  className?: string;
  err?: boolean;
  field?: string;
  title?: string;
  strong?: boolean;
  large?: boolean;
  fitted?: boolean;
  inputStyle?: CSSProperties;
  /** Also given the input, to set its value by hand. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  useEscape(focused && !!onEscape, () => onEscape?.(input.current!), input);
  // React's onChange is the input event; a commit is the native change event.
  useEffect(() => {
    const el = input.current;
    if (!el || !onCommit) return;
    const commit = () => onCommit(el.value);
    el.addEventListener("change", commit);
    return () => el.removeEventListener("change", commit);
  }, [onCommit]);
  return (
    <label className={cx(FIELD, "cursor-text", err ? FIELD_ERR : FIELD_OK, className)} data-field={field} title={title}>
      {prefix && (
        <span className={cx("flex-none text-12 font-semibold", err ? "text-warn-ink" : "text-subtle")} aria-hidden="true">
          {prefix}
        </span>
      )}
      <input
        ref={(el) => {
          input.current = el;
          if (inputRef) inputRef.current = el;
        }}
        type="text"
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        aria-label={label}
        inputMode={numeric ? "decimal" : undefined}
        autoComplete="off"
        className={cx(
          "min-w-0 bg-transparent tabular-nums outline-none placeholder:font-medium placeholder:text-faint",
          err ? "text-warn-ink" : "text-ink",
          large ? "text-16 font-semibold" : strong ? "text-14 font-semibold" : "text-14 font-medium",
          fitted ? "max-w-full flex-none border-b-[1.5px] border-dotted pb-px [&+span]:ml-auto" : "w-full flex-1",
        )}
        style={inputStyle}
        onChange={(e) => onInput?.(e.currentTarget.value, e.currentTarget)}
        onKeyDown={onKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      />
      {unit && (
        <span className="flex-none text-12 text-subtle" aria-hidden="true">
          {unit}
        </span>
      )}
      {readout !== undefined && <span className="flex-none text-12 text-faint tabular-nums">{readout}</span>}
    </label>
  );
}

/** A field that opens a menu of its options. */
export function SelectField<T extends string>({ label, options, current, onPick }: { label: string; options: { value: T; label: string }[]; current: T; onPick: (v: T) => void }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useEscape(open, () => {
    setOpen(false);
    btn.current?.focus();
  }, menu);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const keys = (e: KeyboardEvent) => {
      // Focus can leave the open field by keyboard, to a newer menu or a text field that wants the arrows. On the body nothing does: a press on the menu's edge, or on an option in Safari, leaves it there.
      const focused = document.activeElement;
      if (focused && focused !== document.body && !wrap.current?.contains(focused)) return;
      const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        items[(at + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", keys, true);
    menu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", keys, true);
    };
  }, [open]);
  const now = options.find((o) => o.value === current);
  return (
    <div className="relative min-w-0 flex-1" ref={wrap}>
      <button ref={btn} type="button" className={cx(FIELD, FIELD_OK, "w-full cursor-pointer justify-between text-14 font-medium text-ink [&_svg]:flex-none [&_svg]:text-subtle")} aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        <span>{now?.label ?? ""}</span>
        <Icon name="chevron" size={12} strokeWidth={2.4} />
      </button>
      {open && (
        <div className="absolute top-11 left-0 z-5 flex min-w-full flex-col rounded-9 border border-line bg-white p-1 shadow-menu" role="menu" ref={menu}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="flex h-8 cursor-pointer items-center gap-2 rounded-6 px-2 text-left text-13 font-medium whitespace-nowrap text-ink hover:bg-soft focus-visible:bg-soft focus-visible:outline-hidden touch:min-h-11 touch:min-w-11"
              role="menuitemradio"
              aria-checked={o.value === current}
              onClick={() => {
                setOpen(false);
                btn.current?.focus();
                if (o.value !== current) onPick(o.value);
              }}
            >
              <span className="inline-flex w-3.5 text-accent">{o.value === current && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
