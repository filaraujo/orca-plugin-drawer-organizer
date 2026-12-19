import { useRef, useState } from "react";
import { useHome } from "../../contexts.js";
import { counts, type Naming } from "../../homestore.js";
import { useStore } from "../../store.js";
import type { Project } from "../../sync.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";
import "./Projects.css";

/** What the projects column does through the account (#399). */
export interface ProjectActions {
  createProject(name: string): Promise<Project>;
  renameProject(id: string, name: string): Promise<void>;
  deleteProject(id: string): Promise<void>;
  moveToProject(designId: string, project: string | null): Promise<void>;
  /** The names of the designs in a project, for Delete project…. */
  designsIn(project: string): string[];
  toast(text: string, kind?: "ok" | "err"): void;
}

/**
 * Home's projects column (FINAL · Home projects): All designs, each project with its count and a ⋯
 * on hover for Rename and Delete project…, and New project, which turns into a name field in place.
 * Signed out it draws nothing.
 */
export function ProjectsColumn() {
  const { projects: store, projectActions: actions } = useHome();
  const on = useStore(store, (s) => s.on);
  const projects = useStore(store, (s) => s.projects);
  const placed = useStore(store, (s) => s.placed);
  const count = useStore(store, (s) => s.count);
  const picked = useStore(store, (s) => s.picked);
  const naming = useStore(store, (s) => s.naming);
  const [menu, setMenu] = useState<{ project: Project; anchor: HTMLElement } | null>(null);
  const [deleting, setDeleting] = useState<{ project: Project; designs: string[] } | null>(null);
  if (!on) return null;
  const n = counts(placed);

  /** Enter or a click away keeps the name: a new project is made and picked; Esc (null) cancels. */
  async function named(was: Naming, value: string | null, initial: string) {
    store.set({ naming: null });
    const name = value?.trim();
    if (!name || name === initial) return;
    try {
      if (was.id) await actions.renameProject(was.id, name);
      else {
        const p = await actions.createProject(name);
        store.set({ picked: p.id });
        if (was.move) void actions.moveToProject(was.move, p.id);
      }
    } catch (e) {
      actions.toast(`Couldn’t ${was.id ? "rename" : "make"} the project: ${(e as Error).message}`, "err");
    }
  }

  async function remove(p: Project) {
    setDeleting(null);
    try {
      await actions.deleteProject(p.id);
      if (store.get().picked === p.id) store.set({ picked: null });
    } catch (e) {
      actions.toast(`Couldn’t delete the project: ${(e as Error).message}`, "err");
    }
  }

  return (
    <nav className="d-side" aria-label="Projects">
      <Entry label="All designs" n={count} on={picked === null} onClick={() => store.set({ picked: null })} />
      <span className="sl">{projects.length > 8 ? `Projects · ${projects.length}` : "Projects"}</span>
      <div className="d-projs">
        {projects.map((p) =>
          naming?.id === p.id ? (
            <NameField key={p.id} initial={p.name} label="Project name" onDone={(v) => void named(naming, v, p.name)} />
          ) : (
            <div key={p.id} className="pj">
              <Entry label={p.name} n={n.get(p.id) ?? 0} on={picked === p.id} onClick={() => store.set({ picked: p.id })} />
              <button
                type="button"
                className="ib ghost pj-more"
                aria-label={`${p.name} actions`}
                aria-expanded={menu?.project.id === p.id}
                onClick={(e) => setMenu(menu?.project.id === p.id ? null : { project: p, anchor: e.currentTarget })}
              >
                <Dots />
              </button>
            </div>
          ),
        )}
      </div>
      {naming?.id === null ? (
        <NameField initial="" label="New project name" onDone={(v) => void named(naming, v, "")} />
      ) : (
        <button type="button" className="si add" onClick={() => store.set({ naming: { id: null } })}>
          <Icon name="plus" size={14} />
          New project
        </button>
      )}
      {menu && (
        <Menu anchor={menu.anchor} align="left" width={170} onClose={() => setMenu(null)}>
          <button
            type="button"
            className="mi"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              store.set({ naming: { id: menu.project.id } });
            }}
          >
            Rename
          </button>
          <div className="sep" />
          <button
            type="button"
            className="mi danger"
            role="menuitem"
            onClick={() => {
              setMenu(null);
              setDeleting({ project: menu.project, designs: actions.designsIn(menu.project.id) });
            }}
          >
            Delete project…
          </button>
        </Menu>
      )}
      {deleting && <DeleteProject project={deleting.project} designs={deleting.designs} onOk={() => void remove(deleting.project)} onCancel={() => setDeleting(null)} />}
    </nav>
  );
}

function Entry({ label, n, on, onClick }: { label: string; n: number; on: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`si${on ? " on" : ""}`} aria-current={on ? "true" : undefined} onClick={onClick}>
      <span className="si-n" title={label}>
        {label}
      </span>
      <span className="n">{n}</span>
    </button>
  );
}

/** A project's name, typed in place; `onDone` gets it on Enter or a click away, null on Esc. */
function NameField({ initial, label, onDone }: { initial: string; label: string; onDone: (name: string | null) => void }) {
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  return (
    <input
      className="si-inp"
      defaultValue={initial}
      maxLength={80}
      aria-label={label}
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") {
          e.stopPropagation();
          finish(null);
        }
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

/** Delete project… asks first, naming the designs that go with it everywhere (FINAL · Home projects, other states). */
function DeleteProject({ project, designs, onOk, onCancel }: { project: Project; designs: string[]; onOk: () => void; onCancel: () => void }) {
  const them = `${designs.length} design${designs.length === 1 ? "" : "s"}`;
  return (
    <ConfirmDialog title={`Delete “${project.name}”?`} action="Delete" danger onOk={onOk} onCancel={onCancel}>
      {designs.length > 0 && (
        <>
          <span className="s13">Its {them} are deleted on every device.</span>
          <ul className="dlg-list">
            {designs.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        </>
      )}
    </ConfirmDialog>
  );
}

/**
 * Move to project's submenu in a design's ⋯ menu (#399), beside that menu: No project, each project
 * with the design's own checked, and New project….
 */
export function MoveMenu({
  anchor,
  current,
  projects,
  onPick,
  onNew,
  onClose,
}: {
  anchor: HTMLElement;
  current: string | null;
  projects: readonly Project[];
  onPick: (project: string | null) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const radio = (key: string, label: string, on: boolean, project: string | null) => (
    <button key={key} type="button" className="mi ck-mi" role="menuitemradio" aria-checked={on} onClick={() => onPick(project)}>
      <span className="ck">{on && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
      {label}
    </button>
  );
  return (
    <Menu anchor={anchor} beside onClose={onClose}>
      {radio("none", "No project", current === null, null)}
      <div className="sep" />
      {projects.map((p) => radio(p.id, p.name, current === p.id, p.id))}
      {projects.length > 0 && <div className="sep" />}
      <button type="button" className="mi ck-mi" role="menuitem" onClick={onNew}>
        <span className="ck" />
        New project…
      </button>
    </Menu>
  );
}

/** The ⋯ of a More button. */
export function Dots({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="19" cy="12" r="1.8" />
    </svg>
  );
}
