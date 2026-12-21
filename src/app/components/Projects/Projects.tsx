import { useRef, useState } from "react";
import { useHome } from "../../contexts.js";
import { cx } from "../../cx.js";
import { useEscape } from "../../escape.js";
import { counts, type Naming } from "../../homestore.js";
import { useStore } from "../../store.js";
import type { Project } from "../../sync.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { Icon } from "../Icon/Icon.js";
import { IconButton } from "../IconButton/IconButton.js";
import { Menu, MenuItem, MenuSeparator } from "../Menu/Menu.js";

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
 * Signed out it keeps its place, with All designs and a line saying projects come with signing in,
 * so a sign-in only fills it (FINAL · Home projects · signed out, #548).
 */
export function ProjectsColumn() {
  const { projects: store, projectActions: actions } = useHome();
  const column = useStore(store, (s) => s.column);
  const on = useStore(store, (s) => s.on);
  const projects = useStore(store, (s) => s.projects);
  const placed = useStore(store, (s) => s.placed);
  const count = useStore(store, (s) => s.count);
  const picked = useStore(store, (s) => s.picked);
  const naming = useStore(store, (s) => s.naming);
  const [menu, setMenu] = useState<{ project: Project; anchor: HTMLElement } | null>(null);
  const [deleting, setDeleting] = useState<{ project: Project; designs: string[] } | null>(null);
  if (!column) return null;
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
    <nav
      className="absolute inset-y-0 left-0 flex w-45 flex-col gap-0.5 border-r border-hair bg-wash2 p-2 max-[599.98px]:static max-[599.98px]:w-auto max-[599.98px]:border-r-0 max-[599.98px]:border-b"
      aria-label="Projects"
    >
      <Entry label="All designs" n={count} on={picked === null} onClick={() => store.set({ picked: null })} />
      <span className="flex-none px-2 pt-2.5 pb-1 text-11 font-semibold tracking-[.06em] text-muted uppercase">{projects.length > 8 ? `Projects · ${projects.length}` : "Projects"}</span>
      {on ? (
        <div className="flex min-h-0 flex-col gap-0.5 overflow-y-auto max-[599.98px]:max-h-40" data-list="projects">
          {projects.map((p) =>
            naming?.id === p.id ? (
              <NameField key={p.id} initial={p.name} label="Project name" onDone={(v) => void named(naming, v, p.name)} />
            ) : (
              <div key={p.id} className="group/project relative flex-none">
                <Entry more label={p.name} n={n.get(p.id) ?? 0} on={picked === p.id} onClick={() => store.set({ picked: p.id })} />
                <IconButton
                  label={`${p.name} actions`}
                  size="sm"
                  bare
                  className="absolute top-1.5 right-1.5 text-muted opacity-0 group-[:hover]/project:opacity-100 hover:bg-soft3 hover:text-ink focus-visible:opacity-100 aria-expanded:bg-soft3 aria-expanded:text-ink aria-expanded:opacity-100"
                  aria-expanded={menu?.project.id === p.id}
                  onClick={(e) => setMenu(menu?.project.id === p.id ? null : { project: p, anchor: e.currentTarget })}
                >
                  <Dots />
                </IconButton>
              </div>
            ),
          )}
        </div>
      ) : (
        <p className="px-2 pt-1 text-12 leading-4.25 text-muted2">Sign in to group designs into projects.</p>
      )}
      {!on ? null : naming?.id === null ? (
        <NameField initial="" label="New project name" onDone={(v) => void named(naming, v, "")} />
      ) : (
        <button type="button" className={cx(ENTRY, "px-2 text-muted2 hover:bg-hair [&>svg]:flex-none")} onClick={() => store.set({ naming: { id: null } })}>
          <Icon name="plus" size={14} />
          New project
        </button>
      )}
      {menu && (
        <Menu anchor={menu.anchor} align="left" width={170} onClose={() => setMenu(null)}>
          <MenuItem
            onClick={() => {
              setMenu(null);
              store.set({ naming: { id: menu.project.id } });
            }}
          >
            Rename
          </MenuItem>
          <MenuSeparator />
          <MenuItem
            tone="danger"
            onClick={() => {
              setMenu(null);
              setDeleting({ project: menu.project, designs: actions.designsIn(menu.project.id) });
            }}
          >
            Delete project…
          </MenuItem>
        </Menu>
      )}
      {deleting && <DeleteProject project={deleting.project} designs={deleting.designs} onOk={() => void remove(deleting.project)} onCancel={() => setDeleting(null)} />}
    </nav>
  );
}

/** A row of the column: All designs, a project or New project. */
const ENTRY = "flex h-8.5 w-full flex-none cursor-pointer items-center gap-2 rounded-6 text-left text-13 font-medium";

/** `more`: the row has a ⋯ over its right end, which takes the count's place while it shows. */
function Entry({ label, n, on, more = false, onClick }: { label: string; n: number; on: boolean; more?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cx(ENTRY, more ? "pr-8.5 pl-2" : "px-2", on ? "bg-accent-bg3 text-accent-ink" : "hover:bg-hair group-has-aria-expanded/project:bg-hair")}
      aria-current={on ? "true" : undefined}
      onClick={onClick}
    >
      <span className="min-w-0 truncate" title={label}>
        {label}
      </span>
      <span className="ml-auto text-12 text-muted group-has-aria-expanded/project:invisible group-has-[[aria-expanded]:focus-visible]/project:invisible group-[:hover]/project:invisible">{n}</span>
    </button>
  );
}

/** A project's name, typed in place; `onDone` gets it on Enter or a click away, null on Esc. */
function NameField({ initial, label, onDone }: { initial: string; label: string; onDone: (name: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const finish = (name: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(name);
  };
  useEscape(true, () => finish(null), input);
  return (
    <input
      ref={input}
      className="h-8.5 w-full min-w-0 flex-none rounded-6 border border-accent px-2 text-13 ring-3 ring-accent-a15 outline-none"
      defaultValue={initial}
      maxLength={80}
      aria-label={label}
      // It opens only when asked for, to type a name in at once.
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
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
          <span className="text-13 text-muted2">Its {them} are deleted on every device.</span>
          <ul className="max-h-40 list-disc overflow-y-auto pl-4.5 text-13 leading-5 text-ink">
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
 * Move to project's submenu in a design's ⋯ menu (#399), beside that menu or, on a phone, in its place: No project, each project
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
    <MenuItem key={key} layout="mark" role="menuitemradio" aria-checked={on} onClick={() => onPick(project)}>
      <span className="flex w-3.5 flex-none text-accent">{on && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
      {label}
    </MenuItem>
  );
  return (
    <Menu anchor={anchor} beside onClose={onClose}>
      {radio("none", "No project", current === null, null)}
      <MenuSeparator />
      {projects.map((p) => radio(p.id, p.name, current === p.id, p.id))}
      {projects.length > 0 && <MenuSeparator />}
      <MenuItem layout="mark" onClick={onNew}>
        <span className="flex w-3.5 flex-none text-accent" />
        New project…
      </MenuItem>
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
