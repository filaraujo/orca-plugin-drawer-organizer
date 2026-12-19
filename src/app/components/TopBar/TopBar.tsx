import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useEditor } from "../../contexts.js";
import { useStore } from "../../store.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";
import "./TopBar.css";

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
      <div className="fpanel left lv-over">
        <button type="button" className="fb" aria-label="Designs" title="Designs" onClick={() => on.back()}>
          <Icon name="back" size={20} />
        </button>
        <span className="fsep" />
        <div className="name-slot">
          {design && renaming && <NameField initial={design.name} onDone={finish} />}
          {design && !renaming && (
            <button
              ref={nameBtn}
              type="button"
              className="fname"
              aria-haspopup="menu"
              aria-expanded={!!menu}
              title={design.name}
              onClick={(e) => setMenu(menu ? null : e.currentTarget)}
            >
              <span>{design.name}</span>
              <Icon name="chevron" size={16} />
            </button>
          )}
        </div>
        <span className="saved" hidden={save === "saved"}>
          {save === "saving" ? "Saving…" : save !== "saved" && <span className="tag">Not saved</span>}
        </span>
      </div>
      <div className="fpanel right lv-over">
        <button type="button" className="fb" aria-label="User guide" title="User guide (F1)" onClick={() => on.guide()}>
          <Icon name="help" size={18} />
        </button>
        <span className="fsep" />
        <button type="button" className="fb" aria-label="Undo" title="Undo · Ctrl+Z" disabled={!canUndo} onClick={() => on.undo()}>
          <Icon name="undo" size={18} />
        </button>
        <button type="button" className="fb" aria-label="Redo" title="Redo · Ctrl+Y" disabled={!canRedo} onClick={() => on.redo()}>
          <Icon name="redo" size={18} />
        </button>
        <span className="fgap" />
        <button type="button" className="fexport" aria-expanded={exportOpen} onClick={() => on.exportToggle()}>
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
      className="fname-input"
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
