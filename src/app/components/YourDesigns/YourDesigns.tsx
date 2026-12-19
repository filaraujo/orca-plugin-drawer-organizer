import { useEffect, useRef, useState } from "react";
import type { AccountState, AccountView } from "../../accountstate.js";
import { designStatus } from "../../designstatus.js";
import { relativeTime } from "../../format.js";
import type { SavedDesign } from "../../home.js";
import type { HomeStore } from "../../homestore.js";
import { useStore } from "../../store.js";
import { cx } from "../../cx.js";
import type { DesignSummary } from "../../thumb.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { hideTip, tipProps } from "../AccountSlot/tip.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { size } from "../Examples/Examples.js";
import { Icon } from "../Icon/Icon.js";
import { Menu, MenuItem, MenuSep, Switch } from "../Menu/Menu.js";
import { Button, IconButton } from "../ui/Button.js";
import { Dots, MoveMenu, ProjectsColumn, type ProjectActions } from "../Projects/Projects.js";

/** A design's plan and status once read; `s` is null when its file can't be read. */
export interface RowSummary {
  modified: number;
  s: DesignSummary | null;
}

/** What the rows do with a design, through the host. */
export interface DesignActions {
  open(id: string): void;
  openFile(): void;
  rename(id: string, name: string): void;
  duplicate(id: string): void;
  remove(id: string): void;
}

/** The first sign-in's upload and its result, as the account state has them. */
export type StripView = Pick<AccountView, "upload" | "result">;

/**
 * Home's "Your designs": the heading with Open design file…, the first sign-in's strip, and a row
 * per saved design with its plan, size, tiles, warnings and sync marks. Signed in, the list sits in
 * a card beside the projects column (#399), and designs left Not synced follow the rest under their
 * own sub-header (FINAL · Home groups, #378).
 */
export function YourDesigns({
  host,
  designs,
  summaries,
  marks,
  strip,
  signedIn,
  store,
  account,
  actions,
  projectActions,
}: {
  host: boolean;
  designs: readonly SavedDesign[];
  summaries: ReadonlyMap<string, RowSummary>;
  /** Why each Not synced design isn't synced, by id; synced ones are left out. */
  marks: Readonly<Record<string, string>>;
  strip: StripView | null;
  signedIn: boolean;
  store: HomeStore;
  account?: AccountState;
  actions: DesignActions;
  projectActions: ProjectActions;
}) {
  const on = useStore(store, (s) => s.on);
  const picked = useStore(store, (s) => s.picked);
  const placed = useStore(store, (s) => s.placed);
  const projects = useStore(store, (s) => s.projects);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ d: SavedDesign; anchor: HTMLElement } | null>(null);
  const [stopping, setStopping] = useState<SavedDesign | null>(null);
  const list = useRef<HTMLDivElement>(null);

  const shown = picked ? designs.filter((d) => placed[d.id] === picked) : designs;
  /** Signed in with designs left Not synced: the list splits, synced first. Only in All designs. */
  const grouped = signedIn && picked === null && designs.some((d) => marks[d.id]);
  const projectName = (id: string | null) => (id ? projects.find((p) => p.id === id)?.name : undefined);

  function showNotSynced() {
    const at = list.current?.querySelector("[data-group]") ?? list.current?.querySelector("[data-design][data-not-synced]");
    at?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const row = (d: SavedDesign) => (
    <DesignRow
      key={d.id}
      d={d}
      known={summaries.get(d.id)}
      why={marks[d.id]}
      reasonOnly={grouped}
      renaming={renaming === d.id}
      onOpen={() => actions.open(d.id)}
      onMore={(anchor) => setMenu(menu?.d.id === d.id ? null : { d, anchor })}
      onRenamed={(name) => {
        setRenaming(null);
        if (name && name !== d.name) actions.rename(d.id, name);
      }}
    />
  );

  let rows;
  if (!shown.length) {
    const name = projectName(picked);
    rows = (
      <div
        className={cx(
          "flex items-center justify-center border-2 border-dashed border-line2",
          on ? "m-12 min-h-276 flex-col gap-4 rounded-10 px-24 text-center text-14 text-muted2 max-phone:min-h-180" : "h-180 rounded-14 text-muted",
        )}
        data-empty=""
      >{name ? `No designs in ${name} yet` : "No designs yet"}
      </div>
    );
  } else if (!grouped) rows = shown.map(row);
  else {
    // One keyed list, heading included, so a row that changes group moves rather than remounts (a rename in it keeps its text).
    const left = shown.filter((d) => marks[d.id]);
    rows = [
      ...shown.filter((d) => !marks[d.id]).map(row),
      <h3
        key="not-synced"
        className="m-0 flex h-36 items-center gap-8 border-y border-line-faint bg-ground-soft px-14 text-12 font-semibold text-muted2 first:border-t-0 [&_svg]:flex-none"
        data-group=""
      >
        <AccountGlyph name="offline" size={12} />
        {`Not synced · ${left.length}`}
        <span className="font-normal text-muted">only on this machine</span>
      </h3>,
      ...left.map(row),
    ];
  }
  const listEl = (
    <div
      ref={list}
      className={on ? "ml-180 min-h-300 overflow-hidden max-phone:ml-0 max-phone:min-h-0" : designs.length ? "overflow-hidden rounded-14 border border-line bg-panel" : undefined}
      data-list=""
    >
      {rows}
    </div>
  );

  return (
    <section className="flex flex-col gap-14" data-designs="">
      <div className="flex items-center justify-between gap-12">
        <h2 className="text-20 font-semibold">Your designs</h2>
        <Button variant="soft" size="tall" disabled={!host} onClick={() => actions.openFile()}>
          <Icon name="folder" />
          Open design file…
        </Button>
      </div>
      <div className="flex flex-col" hidden={!strip}>
        {strip && <SyncStrip view={strip} onShow={showNotSynced} onDismiss={() => account?.dismissResult()} />}
      </div>
      <div className={on ? "relative overflow-hidden rounded-14 border border-line bg-panel" : undefined} data-projects-card={on ? "" : undefined}>
        {on && (
          <div className="contents">
            <ProjectsColumn store={store} actions={projectActions} />
          </div>
        )}
        {listEl}
      </div>
      {menu && (
        <RowMenu
          key={menu.d.id}
          d={menu.d}
          anchor={menu.anchor}
          account={account}
          onClose={() => setMenu(null)}
          onRename={() => setRenaming(menu.d.id)}
          onDuplicate={() => actions.duplicate(menu.d.id)}
          onDelete={() => actions.remove(menu.d.id)}
          onNewProject={() => store.set({ naming: { id: null, move: menu.d.id } })}
          onStopSync={() => setStopping(menu.d)}
        />
      )}
      {stopping && account && (
        <ConfirmDialog
          title={`Stop syncing “${stopping.name}”?`}
          action="Stop syncing"
          onCancel={() => setStopping(null)}
          onOk={() => {
            setStopping(null);
            void account.setSyncOn(stopping.id, false);
          }}
        >
          <span className="text-13 text-muted2">
            {projectName(account.projectOf(stopping.id))
              ? `It leaves ${projectName(account.projectOf(stopping.id))} and will only be available on this device.`
              : "It leaves your other machines and stays on this one."}
          </span>
        </ConfirmDialog>
      )}
    </section>
  );
}

/** A design's name, as text or typed in place; the span is transparent, the field filled. */
const NAME =
  "-ml-8 block h-28 max-w-[calc(100%+8px)] overflow-hidden rounded-6 border-0 px-8 text-left text-14 leading-28 font-semibold text-ellipsis whitespace-nowrap text-ink outline-none";
/** A row's size line, coloured by its state. */
const SUB = "h-16 max-w-full overflow-hidden text-12 leading-16 text-ellipsis whitespace-nowrap tabular-nums";

function DesignRow({
  d,
  known,
  why,
  reasonOnly,
  renaming,
  onOpen,
  onMore,
  onRenamed,
}: {
  d: SavedDesign;
  known?: RowSummary;
  why?: string;
  reasonOnly: boolean;
  renaming: boolean;
  onOpen: () => void;
  onMore: (anchor: HTMLElement) => void;
  onRenamed: (name: string | null) => void;
}) {
  const s = known?.s;
  const status = s ? designStatus(s, size(s.drawer)) : null;
  const mark = why && (
    <>
      {status?.sub ? " · " : ""}
      <NotSyncedMark why={why} reasonOnly={reasonOnly} />
    </>
  );
  return (
    <div
      className="group/row flex h-76 cursor-pointer items-center gap-14 pr-8 pl-10 hover:bg-soft [&+&]:border-t [&+&]:border-line-faint"
      data-design=""
      data-not-synced={why ? "" : undefined}
      onClick={(e) => {
        const t = e.target as Element;
        if (!renaming && e.currentTarget.contains(t) && !t.closest("[data-more]")) onOpen();
      }}
    >
      <button
        type="button"
        className={cx(
          "relative flex h-60 w-92 flex-none cursor-pointer items-center justify-center rounded-6 border border-line p-0 [&_svg]:block",
          known && !s ? "bg-soft" : "bg-white",
        )}
        data-thumb={known && !s ? "empty" : ""}
        aria-label={status?.label ? `Open ${d.name}, ${status.label}` : `Open ${d.name}`}>
        {s && <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: s.thumb }} />}
        {status?.badge && (
          <span
            className={cx(
              "absolute -top-6 -right-7 inline-flex h-18 min-w-18 items-center justify-center rounded-9 px-5 text-10 leading-none font-bold text-white shadow-[0_0_0_2px_var(--white)]",
              status.badge.kind === "bad" ? "bg-bad" : "bg-warn",
            )}
            title={status.label}
            data-badge=""
          >
            {status.badge.text}
          </span>
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        {renaming ? (
          <RenameField name={d.name} onDone={onRenamed} />
        ) : (
          <span className={cx(NAME, "cursor-pointer bg-transparent [&_i]:font-normal [&_i]:text-muted [&_i]:not-italic")} title={d.name} data-name="">
            <DesignName name={d.name} />
          </span>
        )}
        {known && !s ? (
          <div className={cx(SUB, "font-semibold text-warn-ink")} data-sub="">
            {"Can't read this file"}
            {mark}
          </div>
        ) : (
          <div className={cx(SUB, status?.bad ? "text-bad-ink" : "text-muted")} data-sub="">
            {status?.sub ?? ""}
            {mark}
          </div>
        )}
      </div>
      <span className="w-96 flex-none text-right text-12 whitespace-nowrap text-muted" data-date="">{relativeTime(d.modified)}</span>
      <IconButton className="h-32 w-32 rounded-8 border border-transparent bg-transparent text-ink2 opacity-55 hover:opacity-100" data-more="" aria-label={`More actions for ${d.name}`} onClick={(e) => onMore(e.currentTarget)}>
        <Dots size={18} />
      </IconButton>
    </div>
  );
}

/** The name typed in place: Enter or a click away keeps it, Esc (null) cancels. */
function RenameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  const finish = (v: string | null) => {
    if (done.current) return;
    done.current = true;
    onDone(v?.trim() || null);
  };
  return (
    <input
      ref={input}
      className={cx(NAME, "w-[calc(100%+8px)] cursor-text bg-soft group-hover/row:bg-line-soft")}
      data-name=""
      defaultValue={name}
      aria-label="Design name"
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
        if (e.key === "Escape") finish(null);
      }}
      onBlur={(e) => finish(e.currentTarget.value)}
    />
  );
}

/** A conflict copy's name, with "(conflict)" in grey (Design rows · A). */
export function DesignName({ name }: { name: string }) {
  const m = /^(.*) \(conflict\)$/.exec(name);
  if (!m) return name;
  return (
    <>
      {m[1]} <i>(conflict)</i>
    </>
  );
}

/**
 * "Not synced" on a design row's size line (Design rows · A), with why on hover. Under the Not
 * synced sub-header, `reasonOnly` shows just the reason ("Over 256 KB"), as the heading says the rest.
 */
function NotSyncedMark({ why, reasonOnly }: { why: string; reasonOnly: boolean }) {
  return (
    <span className="inline-flex items-center gap-4 align-top outline-none [&_svg]:flex-none" data-mark="" tabIndex={0} {...tipProps(() => why)} onClick={hideTip}>
      <AccountGlyph name="offline" size={12} />
      {reasonOnly ? why.split(" · ")[0] : "Not synced"}
    </span>
  );
}

/**
 * A design's ⋯ menu: Rename, Duplicate, Move to project and Sync when signed in, and Delete, which
 * asks again in place for 3 s.
 */
function RowMenu({
  d,
  anchor,
  account,
  onClose,
  onRename,
  onDuplicate,
  onDelete,
  onNewProject,
  onStopSync,
}: {
  d: SavedDesign;
  anchor: HTMLElement;
  account?: AccountState;
  onClose: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onNewProject: () => void;
  onStopSync: () => void;
}) {
  // Read once, as the menu opens.
  const [items] = useState(() => ({ sync: account?.syncItem(d.id) ?? null, move: account?.moveItem(d.id) ?? null, projects: account?.projects() ?? [] }));
  const [armed, setArmed] = useState(false);
  const [sub, setSub] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);
  const { sync, move } = items;
  const syncOff = !!sync && !sync.on && !!sync.blocked;

  return (
    <Menu anchor={anchor} onClose={onClose}>
      <MenuItem
        role="menuitem"
        onClick={() => {
          onClose();
          onRename();
        }}
      >
        Rename
      </MenuItem>
      <MenuItem
        role="menuitem"
        onClick={() => {
          onClose();
          onDuplicate();
        }}
      >
        Duplicate
      </MenuItem>
      {/* Move to project (#399), with the projects in a submenu beside it. A design that can't sync (over 256 KB) has it greyed. */}
      {move &&
        (move.blocked ? (
          <MenuItem tone="off" layout="switch" role="menuitem" aria-disabled="true">
            Move to project
          </MenuItem>
        ) : (
          <MenuItem
            layout="split"
            className="aria-expanded:bg-soft [&_svg]:flex-none [&_svg]:[transform:rotate(-90deg)] [&_svg]:text-muted"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={!!sub}
            onClick={(e) => sub || setSub(e.currentTarget)}
          >
            Move to project
            <Icon name="chevron" size={12} strokeWidth={2.2} />
          </MenuItem>
        ))}
      {sub && move && account && (
        <MoveMenu
          anchor={sub}
          current={move.current}
          projects={items.projects}
          onPick={(project) => {
            onClose();
            if (project !== move.current) void account.moveToProject(d.id, project);
          }}
          onNew={() => {
            onClose();
            onNewProject();
          }}
          onClose={() => setSub(null)}
        />
      )}
      {/* The Sync toggle (#379), set apart by separators; off asks first, since the design leaves every other machine. */}
      {sync && account && (
        <>
          <MenuSep />
          <MenuItem
            tone={syncOff ? "off" : "plain"}
            layout="switch"
            role="menuitemcheckbox"
            aria-checked={sync.on}
            aria-disabled={syncOff ? "true" : undefined}
            onClick={() => {
              if (syncOff) return;
              onClose();
              if (sync.on) onStopSync();
              else void account.setSyncOn(d.id, true);
            }}
          >
            <span className="flex flex-col gap-2">
              Sync
              {syncOff && <small className="text-12 text-muted">{sync.blocked}</small>}
            </span>
            <Switch on={sync.on} off={syncOff} />
          </MenuItem>
          <MenuSep />
        </>
      )}
      <MenuItem
        tone={armed ? "armed" : "danger"}
        role="menuitem"
        onClick={() => {
          if (!armed) return setArmed(true);
          onClose();
          onDelete();
        }}
      >
        {armed ? "Confirm delete" : "Delete"}
      </MenuItem>
    </Menu>
  );
}

/** Above "Your designs": the first sign-in's upload, then its result (First sign-in · A). */
export function SyncStrip({ view, onShow, onDismiss }: { view: StripView; onShow: () => void; onDismiss: () => void }) {
  const { upload, result } = view;
  if (upload) {
    return (
      <div className="flex rounded-10 border border-line bg-white px-14 py-12 text-14 flex-col items-stretch gap-10" role="status">
        <div className="flex items-center gap-10">
          <span className="flex flex-none text-accent">
            <AccountGlyph name="syncing" />
          </span>
          <span className="font-medium">Uploading your designs</span>
          <span className="min-w-0 flex-1" />
          <span className="text-12 text-muted">{`${upload.done} of ${upload.total}`}</span>
        </div>
        <div className="h-6 overflow-hidden rounded-3 bg-line">
          <span className="block h-6 rounded-3 bg-accent [transition:width_.3s]" style={{ width: `${upload.total ? (100 * upload.done) / upload.total : 0}%` }} />
        </div>
      </div>
    );
  }
  if (!result) return null;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return (
    <div className="flex rounded-10 border border-line bg-white px-14 py-12 text-14 items-center gap-12" role="status">
      <span className="flex flex-none text-accent">
        <AccountGlyph name="cloudCheck" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{`${n(result.synced, "design", "designs")} synced.`}</b>
        {` ${result.left} ${result.left === 1 ? "stays" : "stay"} on this machine only.`}
      </span>
      <Button variant="soft" size="strip" onClick={onShow}>
        Show them
      </Button>
      <IconButton variant="close" aria-label="Dismiss" onClick={onDismiss}>
        <AccountGlyph name="close" />
      </IconButton>
    </div>
  );
}
