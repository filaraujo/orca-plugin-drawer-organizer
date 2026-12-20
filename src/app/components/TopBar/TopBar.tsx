import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "../../contexts.js";
import { cx } from "../../cx.js";
import { useStore } from "../../store.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";

const PANEL = "lv-over absolute top-3 z-5 flex h-12 cursor-default items-center gap-0.5 rounded-10 border border-line bg-white p-1 shadow-bar";
const FOCUS = "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent";
const ICON_BTN = "inline-flex size-10 flex-none cursor-pointer items-center justify-center rounded-7 enabled:hover:bg-soft disabled:cursor-default disabled:opacity-35";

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
export function TopBar() {
  const { store, topBar: on } = useEditor();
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
      <div className={cx(PANEL, "left-3 max-w-[calc(100%-260px)]")}>
        <button type="button" className={cx(ICON_BTN, FOCUS, "text-muted2")} aria-label="Designs" title="Designs" onClick={() => on.back()}>
          <Icon name="back" size={20} />
        </button>
        <span className="h-6 w-px flex-none bg-line" />
        <div className="flex min-w-0">
          {design && renaming && <NameField initial={design.name} onDone={finish} />}
          {design && !renaming && (
            <button
              ref={nameBtn}
              type="button"
              className={cx(
                "inline-flex h-10 min-w-0 cursor-pointer items-center gap-1.5 rounded-7 pr-2 pl-2.5 text-14 font-semibold hover:bg-soft aria-expanded:bg-soft [&_svg]:flex-none [&_svg]:text-muted",
                FOCUS,
              )}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              title={design.name}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            >
              <span className="truncate">{design.name}</span>
              <Icon name="chevron" size={16} />
            </button>
          )}
        </div>
        <span className="inline-flex flex-none items-center pr-2 pl-0.5 text-12 whitespace-nowrap text-muted" hidden={save === "saved"}>
          {save === "saving" ? "Saving…" : save !== "saved" && <span className="inline-flex h-6 items-center rounded-6 bg-warn-bg2 px-2 font-semibold text-warn-ink">Not saved</span>}
        </span>
      </div>
      <div className={cx(PANEL, "right-3")}>
        <button type="button" className={cx(ICON_BTN, FOCUS, "text-ink2")} aria-label="User guide" title="User guide (F1)" onClick={() => on.guide()}>
          <Icon name="help" size={18} />
        </button>
        <span className="h-6 w-px flex-none bg-line" />
        <button type="button" className={cx(ICON_BTN, FOCUS, "text-ink2")} aria-label="Undo" title="Undo · Ctrl+Z" disabled={!canUndo} onClick={() => on.undo()}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className={cx(ICON_BTN, FOCUS, "text-ink2")} aria-label="Redo" title="Redo · Ctrl+Y" disabled={!canRedo} onClick={() => on.redo()}>
          <Icon name="redo" size={18} />
        </button>
        <span className="w-1 flex-none" />
        <button type="button" className={cx("inline-flex h-10 flex-none cursor-pointer items-center gap-2 rounded-7 bg-accent px-4 text-14 font-semibold whitespace-nowrap text-white", FOCUS)} aria-expanded={exportOpen} onClick={() => on.exportToggle()}>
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
      className="h-10 w-50 rounded-7 bg-soft px-2.5 text-14 font-semibold outline-hidden inset-ring-[1.5px] inset-ring-accent"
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
