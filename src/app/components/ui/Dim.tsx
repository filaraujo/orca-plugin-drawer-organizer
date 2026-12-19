import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { cx } from "../../cx.js";
import { Icon } from "../Icon/Icon.js";

/**
 * A text field with a prefix, a unit and a readout, on grey (red when `err`). Give `value` to
 * control it, or `defaultValue` (and a `key` to draw it again). `onInput` hears each keystroke,
 * `onCommit` the field's `change` (Enter, or leaving it changed). `large` is a name's 16px text;
 * `own` makes the value bold (a value set here, not inherited) and marks the input `data-own`; `narrow` makes the
 * input as wide as `inputStyle` says, underlined. `className` adds to the field's classes (its width); it must not set what they set.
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
  large = false,
  own = false,
  field,
  title,
  narrow = false,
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
  large?: boolean;
  own?: boolean;
  field?: string;
  title?: string;
  narrow?: boolean;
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
    <label
      className={cx(
        "flex h-40 min-w-0 cursor-text items-center gap-8 rounded-7 px-10 has-[input:disabled]:opacity-55 touch:h-auto touch:min-h-44",
        err ? "bg-warn-tint shadow-[inset_0_0_0_1px_var(--warn)] focus-within:shadow-[inset_0_0_0_2px_var(--warn)]" : "bg-soft hover:bg-soft-hover focus-within:shadow-[inset_0_0_0_1px_var(--accent)]",
        className,
      )}
      data-field={field}
      title={title}
    >
      {prefix && (
        <span className={cx("flex-none text-12 font-semibold", err ? "text-warn-ink" : "text-muted3")} aria-hidden="true">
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
          "w-full min-w-0 border-0 bg-transparent p-0 tabular-nums outline-0 placeholder:font-medium placeholder:text-faint",
          narrow ? "max-w-full flex-none border-b-[1.5px] border-dotted border-current pb-1" : "flex-1",
          large ? "text-16" : "text-14",
          large || own ? "font-semibold" : "font-medium",
          err ? "text-warn-ink" : "text-ink",
        )}
        data-own={own ? "" : undefined}
        style={inputStyle}
        onChange={(e) => onInput?.(e.currentTarget.value, e.currentTarget)}
        onKeyDown={onKeyDown}
      />
      {unit && (
        <span className="flex-none text-12 text-muted3" aria-hidden="true">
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
      <button
        ref={btn}
        type="button"
        className="flex h-40 w-full min-w-0 cursor-pointer items-center justify-between gap-8 rounded-7 border-0 bg-soft px-10 text-14 font-medium text-ink hover:bg-soft-hover focus-within:shadow-[inset_0_0_0_1px_var(--accent)] touch:h-auto touch:min-h-44 [&_svg]:flex-none [&_svg]:text-muted3"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
      >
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
