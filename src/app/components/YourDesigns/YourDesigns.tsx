import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import type { AccountState, AccountView } from "../../accountstate.js";
import { designStatus } from "../../designstatus.js";
import { relativeTime } from "../../format.js";
import type { SavedDesign } from "../../home.js";
import { useHome } from "../../contexts.js";
import { cx } from "../../cx.js";
import { useEscape } from "../../escape.js";
import { useStore } from "../../store.js";
import type { DesignSummary } from "../../thumb.js";
import { AccountGlyph } from "../AccountGlyph/AccountGlyph.js";
import { useTip } from "../AccountSlot/tip.js";
import { Button } from "../Button/Button.js";
import { Card } from "../Card/Card.js";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog.js";
import { size } from "../Examples/Examples.js";
import { Icon } from "../Icon/Icon.js";
import { IconButton } from "../IconButton/IconButton.js";
import { Menu, MenuItem, MenuSeparator, MenuSwitch } from "../Menu/Menu.js";
import { Dots, MoveMenu, ProjectsColumn } from "../Projects/Projects.js";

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
  account,
  actions,
}: {
  host: boolean;
  designs: readonly SavedDesign[];
  summaries: ReadonlyMap<string, RowSummary>;
  /** Why each Not synced design isn't synced, by id; synced ones are left out. */
  marks: Readonly<Record<string, string>>;
  strip: StripView | null;
  signedIn: boolean;
  account?: AccountState;
  actions: DesignActions;
}) {
  // Projects (#399): Home's own store and actions, from `HomeContext`.
  const { projects: store } = useHome();
  const column = useStore(store, (s) => s.column);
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

  /** To the Not synced group, which only All designs has: drawn at once when a project was picked, to scroll to it. */
  function showNotSynced() {
    flushSync(() => store.set({ picked: null }));
    list.current?.querySelector("h3")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
          column ? "m-3 min-h-69 flex-col gap-1 rounded-10 px-6 text-center text-14 text-muted2 max-[599.98px]:min-h-45" : "h-45 rounded-14 text-muted",
        )}
      >
        {name ? `No designs in ${name} yet` : "No designs yet"}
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
        className="flex h-9 items-center gap-2 border-y border-hair bg-wash px-3.5 text-12 font-semibold text-muted2 first:border-t-0 [&>svg]:flex-none"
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
      data-list="designs"
      className={column ? "ml-45 min-h-75 overflow-hidden max-[599.98px]:ml-0 max-[599.98px]:min-h-0" : undefined}
    >
      {rows}
    </div>
  );

  return (
    <section className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-20 font-semibold">Your designs</h2>
        <Button tone="soft" size="lg" disabled={!host} onClick={() => actions.openFile()}>
          <Icon name="folder" />
          Open design file…
        </Button>
      </div>
      <div className="flex flex-col" hidden={!strip}>
        {strip && <SyncStrip view={strip} onShow={showNotSynced} onDismiss={() => account?.dismissResult()} />}
      </div>
      <Card as="div" bare={!column && !designs.length} className="relative overflow-hidden">
        {/* Drawn again on sign-in or out, so a project's open ⋯ or Delete project… doesn't outlive the session (#548). */}
        {column && <ProjectsColumn key={on ? "in" : "out"} />}
        {listEl}
      </Card>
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

/** A design's name, as text or as the field it's renamed in: 8 px out to the left, so the field's text doesn't shift. */
const NAME = "-ml-2 block h-7 max-w-[calc(100%+8px)] truncate px-2 text-14 leading-7 font-semibold";
/** The line under the name: size, tiles, problems and the Not synced mark. */
const SUB = "h-4 max-w-full truncate text-12 leading-4 tabular-nums";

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
  const unreadable = known && !s;
  const status = s ? designStatus(s, size(s.drawer)) : null;
  const mark = why && (
    <>
      {status?.sub ? " · " : ""}
      <NotSyncedMark why={why} reasonOnly={reasonOnly} />
    </>
  );
  return (
    // The row's click is a bigger target for the mouse; the thumbnail is its button, Enter there opens the design.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
    <div
      className="group/row flex h-19 cursor-pointer items-center gap-3.5 pr-2 pl-2.5 hover:bg-soft [[data-design]+&]:border-t [[data-design]+&]:border-hair"
      data-design={d.id}
      data-not-synced={why ? "" : undefined}
      onClick={(e) => {
        const t = e.target as Element;
        if (!renaming && e.currentTarget.contains(t) && !t.closest("[data-more]")) onOpen();
      }}
    >
      <button
        type="button"
        className={cx("relative flex h-15 w-23 flex-none cursor-pointer items-center justify-center rounded-6 border border-line", unreadable ? "bg-soft" : "bg-white")}
        aria-label={status?.label ? `Open ${d.name}, ${status.label}` : `Open ${d.name}`}
      >
        {s && <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: s.thumb }} />}
        {status?.badge && (
          <span
            className={cx(
              "absolute -top-1.5 -right-1.75 inline-flex h-4.5 min-w-4.5 items-center justify-center rounded-9 px-1.25 text-10 leading-none font-bold text-white ring-2 ring-white",
              status.badge.kind === "bad" ? "bg-bad" : "bg-warn",
            )}
            title={status.label}
          >
            {status.badge.text}
          </span>
        )}
      </button>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        {renaming ? (
          <RenameField name={d.name} onDone={onRenamed} />
        ) : (
          <span className={NAME} title={d.name}>
            <DesignName name={d.name} />
          </span>
        )}
        {unreadable ? (
          <div className={cx(SUB, "font-semibold text-warn-ink")}>
            {"Can't read this file"}
            {mark}
          </div>
        ) : (
          <div className={cx(SUB, status?.bad ? "text-bad-ink" : "text-muted")}>
            {status?.sub ?? ""}
            {mark}
          </div>
        )}
      </div>
      <span className="w-24 flex-none text-right text-12 whitespace-nowrap text-muted">{relativeTime(d.modified)}</span>
      <IconButton
        label={`More actions for ${d.name}`}
        bare
        className="text-ink2 opacity-55 hover:opacity-100"
        data-more=""
        onClick={(e) => onMore(e.currentTarget)}
      >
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
  useEscape(true, () => finish(null), input);
  return (
    <input
      ref={input}
      className={cx(NAME, "w-[calc(100%+8px)] cursor-text rounded-6 bg-soft outline-hidden group-hover/row:bg-soft2")}
      defaultValue={name}
      aria-label="Design name"
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(e.currentTarget.value);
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
      {m[1]} <i className="font-normal text-muted not-italic">(conflict)</i>
    </>
  );
}

/**
 * "Not synced" on a design row's size line (Design rows · A), with why on hover. Under the Not
 * synced sub-header, `reasonOnly` shows just the reason ("Over 256 KB"), as the heading says the rest.
 */
function NotSyncedMark({ why, reasonOnly }: { why: string; reasonOnly: boolean }) {
  const { props, tip, hide } = useTip(() => why);
  const [reason, ...rest] = why.split(" · ");
  // What the tip says that the mark doesn't: the button's description, for a screen reader.
  const more = reasonOnly ? rest.join(" · ") : why;
  const moreId = useId();
  return (
    // A button, so focus shows the tip and a screen reader reads the reason, which is otherwise only in the tip.
    // A mouse click goes on to the row and opens the design, as a click on the mark always has; Enter or Space
    // (a click with no `detail`) stays on the mark, which said nothing about opening. `tabIndex` keeps it in
    // WebKit's Tab order, which skips buttons by default.
    <>
      <button
        type="button"
        tabIndex={0}
        className="inline-flex cursor-pointer items-center gap-1 rounded-3 align-top outline-hidden focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent [&>svg]:flex-none"
        aria-describedby={more ? moreId : undefined}
        data-mark=""
        {...props}
        onClick={(e) => {
          hide();
          if (e.detail === 0) e.stopPropagation();
        }}
      >
        <AccountGlyph name="offline" size={12} />
        {reasonOnly ? reason : "Not synced"}
        {tip}
      </button>
      {more && (
        <span id={moreId} hidden>
          {more}
        </span>
      )}
    </>
  );
}

/**
 * A design's ⋯ menu: Rename, Duplicate, Move to project (greyed signed out) and Sync when signed in, and Delete, which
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

  return (
    <Menu anchor={anchor} onClose={onClose}>
      <MenuItem
        onClick={() => {
          onClose();
          onRename();
        }}
      >
        Rename
      </MenuItem>
      <MenuItem
        onClick={() => {
          onClose();
          onDuplicate();
        }}
      >
        Duplicate
      </MenuItem>
      {/* Move to project (#399), with the projects in a submenu beside it, or in this menu's place on a phone. A design that can't sync (over 256 KB) has it greyed; signed out it's greyed and says why (#548). */}
      {account && !move && (
        <MenuItem tone="off">
          <span className="flex flex-col gap-0.5">
            Move to project
            <small className="text-12 text-muted">Sign in to move designs</small>
          </span>
        </MenuItem>
      )}
      {move &&
        (move.blocked ? (
          <MenuItem tone="off">
            Move to project
          </MenuItem>
        ) : (
          <MenuItem
            layout="submenu"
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
          <MenuSeparator />
          <MenuSwitch
            label="Sync"
            on={sync.on}
            blocked={sync.on ? null : sync.blocked}
            onClick={() => {
              onClose();
              if (sync.on) onStopSync();
              else void account.setSyncOn(d.id, true);
            }}
          />
          <MenuSeparator />
        </>
      )}
      <MenuItem
        tone={armed ? "armed" : "danger"}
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
      <Strip stacked>
        <div className="flex items-center gap-2.5">
          <span className="flex flex-none text-accent">
            <AccountGlyph name="syncing" />
          </span>
          <span className="font-medium">Uploading your designs</span>
          <span className="min-w-0 flex-1" />
          <span className="text-12 text-muted">{`${upload.done} of ${upload.total}`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-3 bg-line">
          <span className="block h-1.5 rounded-3 bg-accent transition-[width] duration-300 ease-[ease]" style={{ width: `${upload.total ? (100 * upload.done) / upload.total : 0}%` }} />
        </div>
      </Strip>
    );
  }
  if (!result) return null;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  return (
    <Strip>
      <span className="flex flex-none text-accent">
        <AccountGlyph name="cloudCheck" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="font-semibold">{`${n(result.synced, "design", "designs")} synced.`}</b>
        {` ${result.left} ${result.left === 1 ? "stays" : "stay"} on this machine only.`}
      </span>
      <Button tone="soft" size="sm" onClick={onShow}>
        Show them
      </Button>
      <IconButton label="Dismiss" onClick={onDismiss}>
        <AccountGlyph name="close" />
      </IconButton>
    </Strip>
  );
}

/** The strip's box, its parts in a row or `stacked`. */
function Strip({ stacked = false, children }: { stacked?: boolean; children: ReactNode }) {
  return (
    <div className={cx("flex rounded-10 border border-line bg-white px-3.5 py-3 text-14", stacked ? "flex-col gap-2.5" : "items-center gap-3")} role="status">
      {children}
    </div>
  );
}
