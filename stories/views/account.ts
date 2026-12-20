import type { Account, Handoff, Provider } from "../../src/app/account.js";
import { type AccountState, accountState } from "../../src/app/accountstate.js";
import type { AccountUiDeps } from "../../src/app/accountui.js";
import type { Project, SyncEvent, SyncStatus } from "../../src/app/sync.js";

/** The fake clock every account story reads: sync "just now" is this instant. */
export const NOW = Date.UTC(2026, 0, 15, 12);

export const SAM: Account = { id: "u1", email: "sam@example.com", name: "Sam Rivera", picture: null, providers: ["google"] };

/** A design id the fake sync holds back from the account, and why. */
export type Held = "too-large" | "not-synced" | "sync-off";

/**
 * The account state the app builds, fed by a fake sync engine instead of the Worker: `status`
 * is the engine's, `count` the designs the account holds, `held` the designs it reports Not synced.
 */
export function fakeAccount(
  opts: {
    status?: SyncStatus;
    account?: Account | null;
    count?: number;
    held?: Record<string, Held>;
    names?: Record<string, string>;
    toast?: (text: string) => void;
    /** The account's projects (#399), and which project each design id is in. */
    projects?: Project[];
    placed?: Record<string, string>;
  } = {},
) {
  const listeners = new Set<(e: SyncEvent) => void>();
  const held = opts.held ?? {};
  let projects = [...(opts.projects ?? [])];
  const placed: Record<string, string> = { ...opts.placed };
  let n = 0;
  const byName = (a: Project, b: Project) => a.name.localeCompare(b.name);
  const sync = {
    status: "signed-out" as SyncStatus,
    count: opts.count ?? 0,
    on(l: (e: SyncEvent) => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    notSynced: () => new Set(Object.keys(held)),
    isNotSynced: (id: string) => id in held,
    isTooLarge: (id: string) => held[id] === "too-large",
    isSyncOff: (id: string) => held[id] === "sync-off",
    async setSyncOn(id: string, on: boolean) {
      if (on) delete held[id];
      else held[id] = "sync-off";
      emit({ type: "not-synced", ids: Object.keys(held) });
    },
    projects: () => projects,
    projectOf: (id: string) => placed[id] ?? null,
    async moveToProject(id: string, p: string | null) {
      if (p) placed[id] = p;
      else delete placed[id];
      if (p && held[id] && held[id] !== "too-large") {
        delete held[id]; // moving into a project syncs it
        emit({ type: "not-synced", ids: Object.keys(held) });
      }
      emit({ type: "projects" });
    },
    async createProject(name: string) {
      const p = { id: `new${++n}`, name };
      projects = [...projects, p].sort(byName);
      emit({ type: "projects" });
      return p;
    },
    async renameProject(id: string, name: string) {
      projects = projects.map((p) => (p.id === id ? { id, name } : p)).sort(byName);
      emit({ type: "projects" });
    },
    async deleteProject(id: string) {
      projects = projects.filter((p) => p.id !== id);
      for (const [d, p] of Object.entries(placed)) if (p === id) delete placed[d];
      emit({ type: "projects" });
    },
  };
  const state = accountState(sync, { now: () => NOW, nameOf: (id) => opts.names?.[id], toast: opts.toast ?? (() => {}) });
  const emit = (e: SyncEvent) => listeners.forEach((l) => l(e));
  const account = opts.account === undefined ? SAM : opts.account;
  if (account) state.signedIn(account, false);
  const status = opts.status ?? (account ? "synced" : "signed-out");
  if (status !== "signed-out") emit({ type: "status", status });
  return { state, emit };
}

/** A sign-in server that answers as told; a step left out never answers. */
export function fakeClient(opts: { providers?: Provider[]; handoff?: "waits" | "expires" | "confirms" | "unreachable" } = {}) {
  const never = <T>(signal?: AbortSignal) =>
    new Promise<T>((_, reject) => signal?.addEventListener("abort", () => reject(signal.reason)));
  const handoff: Handoff = {
    code: "K7QP-42",
    page: "drawers.exactfit.design/link",
    url: "https://drawers.exactfit.design/link?code=K7QP-42",
    wait: ({ signal } = {}) =>
      opts.handoff === "expires" ? Promise.resolve(null) : opts.handoff === "confirms" ? new Promise((ok) => setTimeout(() => ok(SAM), 300)) : never(signal),
  };
  return {
    providers: () => (opts.providers ? Promise.resolve(opts.providers) : never<Provider[]>()),
    startHandoff: () => (opts.handoff === "unreachable" ? Promise.reject(new Error("offline")) : opts.handoff ? Promise.resolve(handoff) : never<Handoff>()),
  } as unknown as AccountUiDeps["client"];
}

/** What the account UI is handed; sign-in and sign-out do nothing, or `signOut` never ends. */
export function deps(state: AccountState, more: Partial<AccountUiDeps> = {}): AccountUiDeps {
  return { state, client: fakeClient(), orca: false, signInHere() {}, signedIn() {}, signOut: async () => {}, ...more };
}

/** Closes what the account UI put on `document.body`: dialogs, menus, tooltips. */
export function clearBody() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  // Escape closes one menu at a time; a press outside closes a submenu and its menu together.
  document.dispatchEvent(new PointerEvent("pointerdown"));
  // React's menus and dialogs close on those and remove themselves: taking their nodes away
  // first makes React's own removal throw.
  const react = (el: Element) => Object.keys(el).some((k) => k.startsWith("__reactFiber$"));
  for (const el of document.body.querySelectorAll(":scope > [data-scrim], :scope > [role=menu], :scope > [role=tooltip]")) if (!react(el)) el.remove();
}
