import { useRef, useState } from "react";
import { counts, type HomeStore, type Naming } from "../../homestore.js";
import { useStore } from "../../store.js";
import type { Project } from "../../sync.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { Icon } from "../Icon/Icon.js";
import { Menu } from "../Menu/Menu.js";
import { cx } from "../../cx.js";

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
export function ProjectsColumn({ store, actions }: { store: HomeStore; actions: ProjectActions }) {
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
    <nav
      className="absolute top-0 bottom-0 left-0 flex w-180 flex-col gap-2 border-r border-line-faint bg-[#FAFBFC] p-8 max-phone:static max-phone:w-auto max-phone:border-r-0 max-phone:border-b"
      aria-label="Projects"
    >
      <Entry label="All designs" n={count} on={picked === null} onClick={() => store.set({ picked: null })} />
      <span className="flex-none px-8 pt-10 pb-4 text-11 font-semibold tracking-[.06em] text-muted uppercase">{projects.length > 8 ? `Projects · ${projects.length}` : "Projects"}</span>
      <div className="flex min-h-0 flex-col gap-2 overflow-y-auto max-phone:max-h-160">
        {projects.map((p) =>
          naming?.id === p.id ? (
            <NameField key={p.id} initial={p.name} label="Project name" onDone={(v) => void named(naming, v, p.name)} />
          ) : (
            <div key={p.id} className="group/pj relative flex-none">
              <Entry label={p.name} n={n.get(p.id) ?? 0} on={picked === p.id} project onClick={() => store.set({ picked: p.id })} />
              <button
                type="button"
                className="ib ghost absolute top-6 right-6 h-22 w-22 rounded-5 text-muted opacity-0 group-hover/pj:opacity-100 hover:bg-[#DDE1E6] hover:text-ink focus-visible:opacity-100 aria-expanded:bg-[#DDE1E6] aria-expanded:text-ink aria-expanded:opacity-100"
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
        <button type="button" className={cx(SI, "bg-transparent text-muted2 hover:bg-line-faint [&_svg]:flex-none")} data-item="add" onClick={() => store.set({ naming: { id: null } })}>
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

/** A projects-column entry's look; `.add` and `.on` add their colours. */
const SI = "flex h-34 w-full flex-none cursor-pointer items-center gap-8 rounded-6 border-0 px-8 text-left text-13 font-medium";

/** `project`: one of the projects, which leaves room for its ⋯ and hides its count while that shows. */
function Entry({ label, n, on, project = false, onClick }: { label: string; n: number; on: boolean; project?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className={cx(
        SI,
        on ? "bg-[#E3F4F2] text-accent-ink" : "bg-transparent text-ink hover:bg-line-faint",
        project && "pr-34",
        project && !on && "group-has-[[aria-expanded=true]]/pj:bg-line-faint",
      )}
      data-item=""
      aria-current={on ? "true" : undefined}
      onClick={onClick}
    >
      <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap" title={label}>
        {label}
      </span>
      <span
        className={cx(
          "ml-auto text-12 text-muted",
          project && "group-hover/pj:invisible group-has-[[aria-expanded]:focus-visible]/pj:invisible group-has-[[aria-expanded=true]]/pj:invisible",
        )}
        data-count=""
      >
        {n}
      </span>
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
      className="h-34 w-full min-w-0 flex-none rounded-6 border border-accent px-8 text-13 text-ink shadow-[0_0_0_3px_rgba(11,122,112,.15)] outline-none"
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
          <ul className="m-0 max-h-160 overflow-y-auto pl-18 text-13 leading-20 text-ink">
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
    <button key={key} type="button" className="mi flex items-center gap-10" role="menuitemradio" aria-checked={on} onClick={() => onPick(project)}>
      <span className="flex w-14 flex-none text-accent">{on && <Icon name="check" size={14} strokeWidth={2.4} />}</span>
      {label}
    </button>
  );
  return (
    <Menu anchor={anchor} beside onClose={onClose}>
      {radio("none", "No project", current === null, null)}
      <div className="sep" />
      {projects.map((p) => radio(p.id, p.name, current === p.id, p.id))}
      {projects.length > 0 && <div className="sep" />}
      <button type="button" className="mi flex items-center gap-10" role="menuitem" onClick={onNew}>
        <span className="flex w-14 flex-none text-accent" />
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
