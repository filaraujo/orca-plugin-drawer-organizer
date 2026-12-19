import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cx } from "../../cx.js";
import { useStore, type EditorStore } from "../../store.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";

/** A floating bar; `lv-over` tells the plan's view to leave pointer events over it alone. */
const PANEL =
  "lv-over absolute top-12 z-5 flex h-48 cursor-default items-center gap-2 rounded-10 border border-line bg-white p-4 shadow-menu [&_button:focus-visible]:outline-2 [&_button:focus-visible]:-outline-offset-2 [&_button:focus-visible]:outline-accent";
/** A bar's icon button; its colour is set beside it. */
const FB =
  "inline-flex h-40 w-40 flex-none cursor-pointer items-center justify-center rounded-7 border-0 bg-transparent p-0 hover:not-disabled:bg-soft disabled:cursor-default disabled:opacity-35";
const SEP = "h-24 w-1 flex-none bg-line";

export interface TopBarEvents {
  back(): void;
  guide(): void;
  undo(): void;
  redo(): void;
  /** Opens the Export popover, or closes it when open. */
  exportToggle(): void;
  /** Renaming ended: `name` typed (trimmed), or `null` when cancelled. */
  renamed(name: string | null): void;
  duplicate(): void;
  openFile(): void;
}

/** The bars floating at the top of the plan: back, the design's name and save state; guide, undo, redo, Export. */
export function TopBar({ store, on }: { store: EditorStore; on: TopBarEvents }) {
  const design = useStore(store, (s) => s.design);
  const renaming = useStore(store, (s) => s.renaming);
  const save = useStore(store, (s) => s.save);
  const canUndo = useStore(store, (s) => s.canUndo);
  const canRedo = useStore(store, (s) => s.canRedo);
  const exportOpen = useStore(store, (s) => s.exp.open);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const nameBtn = useRef<HTMLButtonElement>(null);
  const refocus = useRef(false);

  // Back on the name once renaming ends with Enter or Esc.
  useEffect(() => {
    if (renaming || !refocus.current) return;
    refocus.current = false;
    nameBtn.current?.focus();
  }, [renaming]);

  const finish = (name: string | null, focus: boolean) => {
    refocus.current = focus;
    on.renamed(name);
  };

  return (
    <>
      <div className={cx(PANEL, "left-12 max-w-[calc(100%-260px)]")}>
        <button type="button" className={cx(FB, "text-muted2")} aria-label="Designs" title="Designs" onClick={() => on.back()}>
          <Icon name="back" size={20} />
        </button>
        <span className={SEP} />
        <div className="flex min-w-0">
          {design && renaming && <NameField initial={design.name} onDone={finish} />}
          {design && !renaming && (
            <button
              ref={nameBtn}
              type="button"
              className="inline-flex h-40 min-w-0 cursor-pointer items-center gap-6 rounded-7 border-0 bg-transparent pr-8 pl-10 text-14 font-semibold text-ink hover:bg-soft aria-expanded:bg-soft [&_svg]:flex-none [&_svg]:text-muted"
              aria-haspopup="menu"
              aria-expanded={!!menu}
              title={design.name}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            >
              <span className="overflow-hidden text-ellipsis whitespace-nowrap">{design.name}</span>
              <Icon name="chevron" size={16} />
            </button>
          )}
        </div>
        <span className="inline-flex flex-none items-center pr-8 pl-2 text-12 whitespace-nowrap text-muted" hidden={save === "saved"}>
          {save === "saving" ? "Saving…" : save !== "saved" && <span className="inline-flex h-24 items-center rounded-6 bg-warn-tint px-8 font-semibold text-warn-ink">Not saved</span>}
        </span>
      </div>
      <div className={cx(PANEL, "right-12")}>
        <button type="button" className={cx(FB, "text-ink2")} aria-label="User guide" title="User guide (F1)" onClick={() => on.guide()}>
          <Icon name="help" size={18} />
        </button>
        <span className={SEP} />
        <button type="button" className={cx(FB, "text-ink2")} aria-label="Undo" title="Undo · Ctrl+Z" disabled={!canUndo} onClick={() => on.undo()}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className={cx(FB, "text-ink2")} aria-label="Redo" title="Redo · Ctrl+Y" disabled={!canRedo} onClick={() => on.redo()}>
          <Icon name="redo" size={18} />
        </button>
        <span className="w-4 flex-none" />
        <button
          type="button"
          className="inline-flex h-40 flex-none cursor-pointer items-center gap-8 rounded-7 border-0 bg-accent px-16 text-14 font-semibold whitespace-nowrap text-white" aria-expanded={exportOpen} onClick={() => on.exportToggle()}>
          <Icon name="download" size={16} strokeWidth={2.2} />
          Export
        </button>
      </div>
      {menu && (
        <Menu anchor={menu} align="left" gap={8} onClose={() => setMenu(null)}>
          <button
            type="button"
            className="mi"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              store.set({ renaming: true });
            }}
          >
            Rename
          </button>
          <button
            type="button"
            className="mi"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              on.duplicate();
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className="mi"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              on.openFile();
            }}
          >
            Open design file…
          </button>
        </Menu>
      )}
    </>
  );
}

/** The design's name, typed over: Enter keeps it, Esc drops it, leaving the field keeps it. */
function NameField({ initial, onDone }: { initial: string; onDone: (name: string | null, refocus: boolean) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useLayoutEffect(() => {
    input.current?.focus();
    input.current?.select();
    // Taken away from outside (another design opened): its blur on removal renames nothing.
    return () => void (done.current = true);
  }, []);
  const finish = (keep: boolean, refocus: boolean) => {
    if (done.current) return;
    done.current = true;
    onDone(keep ? input.current!.value.trim() : null, refocus);
  };
  return (
    <input
      ref={input}
      className="h-40 w-200 rounded-7 border-0 bg-soft px-10 text-14 font-semibold text-ink shadow-[inset_0_0_0_1.5px_var(--accent)] outline-0"
      defaultValue={initial}
      aria-label="Design name"
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true, true);
        if (e.key === "Escape") finish(false, true);
      }}
      onBlur={() => finish(true, false)}
    />
  );
}
