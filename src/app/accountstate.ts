import type { Account } from "./account.js";
import { relativeTime } from "./format.js";
import type { Project, Sync, SyncStatus } from "./sync.js";

/** What Home's account UI shows (#323): the header avatar, the first sign-in's upload and its result. */
export interface AccountView {
  account: Account | null;
  initials: string;
  /** The first sign-in's upload, while it runs. */
  upload: { done: number; total: number } | null;
  /** After a sign-in that left designs Not synced, until dismissed. */
  result: { synced: number; left: number } | null;
}

type SyncLike = Pick<
  Sync,
  | "on"
  | "status"
  | "count"
  | "notSynced"
  | "isNotSynced"
  | "isTooLarge"
  | "isSyncOff"
  | "setSyncOn"
  | "projects"
  | "projectOf"
  | "moveToProject"
  | "createProject"
  | "renameProject"
  | "deleteProject"
>;

export function initials(a: Pick<Account, "name" | "email">): string {
  const words = (a.name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length) return (words[0][0] + (words.length > 1 ? words.at(-1)![0] : "")).toUpperCase();
  return a.email.slice(0, 1).toUpperCase();
}

/**
 * The account UI's state, fed by the sync engine's events. `signedIn(account, true)` after a
 * sign-in (its pass is the first sign-in's upload), `false` when the app opens with a session.
 */
export function accountState(sync: SyncLike, opts: { now?: () => number; nameOf(id: string): string | undefined; toast(text: string): void }) {
  const now = opts.now ?? Date.now;
  const view: AccountView = { account: null, initials: "", upload: null, result: null };
  let status: SyncStatus = sync.status;
  let lastSynced = 0;
  /** A pass started by a sign-in is running: its upload shows, and its uploads aren't toasted. */
  let signingIn = false;
  /** Designs Not synced at the end of the last pass while signed in: one of these uploading later is toasted. */
  let heldBack = new Set<string>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());

  sync.on((e) => {
    switch (e.type) {
      case "status":
        status = e.status;
        if (status === "signed-out") {
          view.account = null;
          view.upload = view.result = null;
          signingIn = false;
          heldBack = new Set();
        } else if (status === "synced" || status === "offline") {
          if (status === "synced") lastSynced = now();
          if (signingIn) {
            signingIn = false;
            view.upload = null;
            const left = sync.notSynced().size;
            if (status === "synced" && left) view.result = { synced: sync.count, left };
          }
          if (view.account) heldBack = new Set(sync.notSynced());
        }
        break;
      case "uploading":
        if (signingIn) view.upload = { done: e.done, total: e.total };
        break;
      case "synced":
        if (heldBack.delete(e.id)) opts.toast(`“${opts.nameOf(e.id) ?? "Design"}” synced`);
        return;
      case "not-synced":
      case "designs-changed":
      case "projects":
        break;
      default:
        return;
    }
    changed();
  });

  return {
    get view(): Readonly<AccountView> {
      return view;
    },

    signedIn(account: Account, viaSignIn: boolean) {
      view.account = account;
      view.initials = initials(account);
      signingIn = viaSignIn;
      changed();
    },

    /** The status words: `tip` on the avatar's hover, `menu` in its menu. */
    status(): { status: SyncStatus; tip: string; menu: string } {
      if (status === "syncing") return { status, tip: "Syncing…", menu: "Syncing…" };
      if (status === "offline") {
        const t = "Offline · changes sync when you’re back";
        return { status, tip: t, menu: t };
      }
      const when = relativeTime(lastSynced, now());
      return { status, tip: `Synced · ${when}`, menu: `Synced ${when}` };
    },

    /** Why a design is Not synced, for the tooltip on its mark, or null when it's synced. */
    notSynced(id: string): string | null {
      if (!sync.isNotSynced(id)) return null;
      if (sync.isSyncOff(id)) return "Sync off · turned off for this design";
      if (sync.isTooLarge(id)) return "Over 256 KB · too large to sync";
      if (!view.account) return "Signed out · syncs when you sign in";
      return "Not uploaded · tries again on the next pass";
    },

    /**
     * The Sync item in a design's menu (#379), or null when signed out: checked when the design is in
     * the account, with why it can't be turned on when it can't (FINAL · Sync toggle: the reason alone).
     */
    syncItem(id: string): { on: boolean; blocked: string | null } | null {
      if (!view.account) return null;
      const on = !sync.isNotSynced(id);
      return { on, blocked: !on && sync.isTooLarge(id) ? "Over 256 KB" : null };
    },

    /** Turns sync on or off for one design; off removes it from the account and the other machines. */
    setSyncOn(id: string, on: boolean): Promise<void> {
      return sync.setSyncOn(id, on);
    },

    /** The account's projects (#399); none while signed out, when Home has no projects column. */
    projects(): readonly Project[] {
      return view.account ? sync.projects() : [];
    },

    /** The project a design is in, or null. */
    projectOf(id: string): string | null {
      return view.account ? sync.projectOf(id) : null;
    },

    /**
     * The Move to project item in a design's menu (#399), or null when signed out: the project it's
     * in, and `blocked` for a design that can't sync (over 256 KB). Moving one that isn't synced syncs it.
     */
    moveItem(id: string): { current: string | null; blocked: boolean } | null {
      if (!view.account) return null;
      return { current: sync.projectOf(id), blocked: sync.isTooLarge(id) };
    },

    moveToProject(id: string, project: string | null): Promise<void> {
      return sync.moveToProject(id, project);
    },
    createProject(name: string): Promise<Project> {
      return sync.createProject(name);
    },
    renameProject(id: string, name: string): Promise<void> {
      return sync.renameProject(id, name);
    },
    deleteProject(id: string): Promise<void> {
      return sync.deleteProject(id);
    },

    dismissResult() {
      view.result = null;
      changed();
    },

    on(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type AccountState = ReturnType<typeof accountState>;
