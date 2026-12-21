import type { Account } from "./account.js";
import { relativeTime } from "./format.js";
import { createStore } from "./store.js";
import type { Project, Sync, SyncStatus } from "./sync.js";

/** What Home's account UI shows (#323): the header avatar, the first sign-in's upload and its result. */
export interface AccountView {
  account: Account | null;
  initials: string;
  /** The first sign-in's upload, while it runs. */
  upload: { done: number; total: number } | null;
  /** After a sign-in that left designs Not synced, until dismissed or none are left; its counts follow the sync engine's. */
  result: { synced: number; left: number } | null;
  /** The sync engine's status, and when it last finished a pass. */
  status: SyncStatus;
  lastSynced: number;
  /**
   * Bumped on every event, so the store tells its subscribers even when none of the fields above
   * changed: what `notSynced`, `projects` and the other methods read lives in the sync engine, and
   * Home's subscriber reads it again on each one.
   */
  rev: number;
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
 * The account UI's state, fed by the sync engine's events, in `store` (replaced on every change,
 * never edited). `signedIn(account, true)` after a sign-in (its pass is the first sign-in's upload),
 * `false` when the app opens with a session.
 */
export function accountState(sync: SyncLike, opts: { now?: () => number; nameOf(id: string): string | undefined; toast(text: string): void }) {
  const now = opts.now ?? Date.now;
  const store = createStore<AccountView>({ account: null, initials: "", upload: null, result: null, status: sync.status, lastSynced: 0, rev: 0 });
  const st = store.get;
  /** Every change tells the readers, as the sync engine's own state may have changed with it. */
  const change = (patch: Partial<AccountView>) =>
    store.set((s) => {
      const next = { ...s, ...patch, rev: s.rev + 1 };
      // The result's counts follow the designs still Not synced (#540): one deleted, turned on or
      // moved into a project leaves it; the line goes when none are left.
      if (next.result && !("result" in patch)) {
        const left = sync.notSynced().size;
        next.result = left ? { synced: sync.count, left } : null;
      }
      return next;
    });
  /** A pass started by a sign-in is running: its upload shows, and its uploads aren't toasted. */
  let signingIn = false;
  /** Designs Not synced at the end of the last pass while signed in: one of these uploading later is toasted. */
  let heldBack = new Set<string>();
  sync.on((e) => {
    switch (e.type) {
      case "status": {
        const status = e.status;
        const next: Partial<AccountView> = { status };
        if (status === "signed-out") {
          Object.assign(next, { account: null, upload: null, result: null });
          signingIn = false;
          heldBack = new Set();
        } else if (status === "synced" || status === "offline") {
          if (status === "synced") next.lastSynced = now();
          if (signingIn) {
            signingIn = false;
            next.upload = null;
            const left = sync.notSynced().size;
            if (status === "synced" && left) next.result = { synced: sync.count, left };
          }
          if (st().account) heldBack = new Set(sync.notSynced());
        }
        return change(next);
      }
      case "uploading":
        return change(signingIn ? { upload: { done: e.done, total: e.total } } : {});
      case "synced":
        if (heldBack.delete(e.id)) opts.toast(`“${opts.nameOf(e.id) ?? "Design"}” synced`);
        return;
      case "not-synced":
      case "designs-changed":
      case "projects":
        return change({});
    }
  });

  return {
    /** What the account UI shows; read in a component with `useStore`. */
    store,
    /** The state as it is now. */
    get view(): Readonly<AccountView> {
      return st();
    },

    signedIn(account: Account, viaSignIn: boolean) {
      signingIn = viaSignIn;
      change({ account, initials: initials(account) });
    },

    /** The status words: `tip` on the avatar's hover, `menu` in its menu. */
    status(): { status: SyncStatus; tip: string; menu: string } {
      const { status, lastSynced } = st();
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
      if (!st().account) return "Signed out · syncs when you sign in";
      return "Not uploaded · tries again on the next pass";
    },

    /**
     * The Sync item in a design's menu (#379), or null when signed out: checked when the design is in
     * the account, with why it can't be turned on when it can't (FINAL · Sync toggle: the reason alone).
     */
    syncItem(id: string): { on: boolean; blocked: string | null } | null {
      if (!st().account) return null;
      const on = !sync.isNotSynced(id);
      return { on, blocked: !on && sync.isTooLarge(id) ? "Over 256 KB" : null };
    },

    /** Turns sync on or off for one design; off removes it from the account and the other machines. */
    setSyncOn(id: string, on: boolean): Promise<void> {
      return sync.setSyncOn(id, on);
    },

    /** The account's projects (#399); none while signed out, when Home's projects column lists none (#548). */
    projects(): readonly Project[] {
      return st().account ? sync.projects() : [];
    },

    /** The project a design is in, or null. */
    projectOf(id: string): string | null {
      return st().account ? sync.projectOf(id) : null;
    },

    /**
     * The Move to project item in a design's menu (#399), or null when signed out: the project it's
     * in, and `blocked` for a design that can't sync (over 256 KB). Moving one that isn't synced syncs it.
     */
    moveItem(id: string): { current: string | null; blocked: boolean } | null {
      if (!st().account) return null;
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
      change({ result: null });
    },
  };
}

export type AccountState = ReturnType<typeof accountState>;
