import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { glyphMarkup, type GlyphName } from "../../glyphs.js";
import { pictureMarkup, type PictureName } from "../../pictures.js";
import { Icon } from "../Icon/Icon.js";

/** Buttons, one of them on. */
export function Seg<T extends string>({ options, current, onPick, className = "seg" }: { options: { value: T; label: ReactNode }[]; current: T; onPick: (v: T) => void; className?: string }) {
  return (
    <div className={className} role="group">
      {options.map((o) => (
        <button key={o.value} type="button" className={o.value === current ? "on" : ""} aria-pressed={o.value === current} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A glyph of `glyphs.ts`, drawn on or off. */
export function Glyph({ name, on }: { name: GlyphName; on: boolean }) {
  return <svg width={24} height={17} viewBox="0 0 64 44" className="gl" aria-hidden="true" dangerouslySetInnerHTML={{ __html: glyphMarkup(name, on) }} />;
}

/** A picture of `pictures.ts`. */
export function Picture({ name, width = 48, height = 36 }: { name: PictureName; width?: number; height?: number }) {
  return <svg width={width} height={height} viewBox="0 0 48 36" aria-hidden="true" dangerouslySetInnerHTML={{ __html: pictureMarkup(name) }} />;
}

/** Buttons with a glyph each, one of them on; `onHover` hears the one under the pointer. */
export function GlyphSeg<T extends string>({
  options,
  current,
  onPick,
  onHover,
}: {
  options: { value: T; label: string; glyph: GlyphName }[];
  current: T;
  onPick: (v: T) => void;
  onHover?: (v: T | null) => void;
}) {
  return (
    <div className="pseg sm" role="group">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === current ? "on" : ""}
          aria-pressed={o.value === current}
          onClick={() => onPick(o.value)}
          onPointerEnter={onHover && (() => onHover(o.value))}
          onPointerLeave={onHover && (() => onHover(null))}
        >
          <Glyph name={o.glyph} on={o.value === current} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * A text field with a prefix, a unit and a readout. Give `value` to
 * control it, or `defaultValue` (and a `key` to draw it again). `onInput` hears each keystroke,
 * `onCommit` the field's `change` (Enter, or leaving it changed).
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
  onKeyDown,
  className,
  err = false,
  field,
  title,
  inputClassName,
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
  onKeyDown?: (e: ReactKeyboardEvent<HTMLInputElement>) => void;
  className?: string;
  err?: boolean;
  field?: string;
  title?: string;
  inputClassName?: string;
  inputStyle?: CSSProperties;
  /** Also given the input, to set its value by hand. */
  inputRef?: RefObject<HTMLInputElement | null>;
}) {
  const input = useRef<HTMLInputElement>(null);
  // React's onChange is the input event; a commit is the native change event.
  useEffect(() => {
    const el = input.current;
    if (!el || !onCommit) return;
    const commit = () => onCommit(el.value);
    el.addEventListener("change", commit);
    return () => el.removeEventListener("change", commit);
  }, [onCommit]);
  return (
    <label className={`dim${className ? ` ${className}` : ""}${err ? " err" : ""}`} data-field={field} title={title}>
      {prefix && (
        <span className="pre" aria-hidden="true">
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
        className={inputClassName}
        style={inputStyle}
        onChange={(e) => onInput?.(e.currentTarget.value, e.currentTarget)}
        onKeyDown={onKeyDown}
      />
      {unit && (
        <span className="unit" aria-hidden="true">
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
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const keys = (e: KeyboardEvent) => {
      const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
        btn.current?.focus();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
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
      <button ref={btn} type="button" className="dim sel w-full cursor-pointer justify-between border-0 text-14 font-medium text-ink touch:h-auto touch:min-h-44 [&_svg]:flex-none [&_svg]:text-muted3" aria-haspopup="menu" aria-expanded={open} aria-label={label} onClick={() => setOpen(!open)}>
        <span>{now?.label ?? ""}</span>
        <Icon name="chevron" size={12} strokeWidth={2.4} />
      </button>
      {open && (
        <div className="absolute top-44 left-0 z-5 box-border flex min-w-full flex-col rounded-9 border border-line bg-white p-4 shadow-[0_4px_14px_rgba(20,25,30,.10)]" role="menu" ref={menu}>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              className="flex h-32 cursor-pointer items-center gap-8 rounded-6 border-0 bg-transparent px-8 text-left text-13 font-medium whitespace-nowrap text-ink hover:bg-soft hover:outline-0 focus-visible:bg-soft focus-visible:outline-0 touch:min-h-44 touch:min-w-44"
              role="menuitemradio"
              aria-checked={o.value === current}
              onClick={() => {
                setOpen(false);
                btn.current?.focus();
                if (o.value !== current) onPick(o.value);
              }}
            >
              <span className="inline-flex w-14 text-accent">{o.value === current && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
