import { describe, expect, it } from "vitest";
import { accountState } from "../src/app/accountstate.js";
import type { SyncEvent, SyncStatus } from "../src/app/sync.js";

const sam = { id: "u1", email: "sam@example.com", name: "Sam Rivera", picture: null, providers: ["github" as const] };

/** Stands in for `createSync()`: the test plays its events and sets what it reports. */
function fakeSync() {
  const listeners = new Set<(e: SyncEvent) => void>();
  const f = {
    status: "signed-out" as SyncStatus,
    count: 0,
    held: new Set<string>(),
    large: new Set<string>(),
    on(l: (e: SyncEvent) => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    notSynced: () => f.held as ReadonlySet<string>,
    isNotSynced: (id: string) => f.held.has(id) || f.large.has(id),
    isTooLarge: (id: string) => f.large.has(id),
    off: new Set<string>(),
    isSyncOff: (id: string) => f.off.has(id),
    turned: [] as [string, boolean][],
    async setSyncOn(id: string, on: boolean) {
      f.turned.push([id, on]);
    },
    placed: {} as Record<string, string>,
    projects: () => [{ id: "p1", name: "Kitchen" }],
    projectOf: (id: string) => f.placed[id] ?? null,
    async moveToProject(id: string, p: string | null) {
      if (p) f.placed[id] = p;
      else delete f.placed[id];
    },
    createProject: async (name: string) => ({ id: "p2", name }),
    async renameProject() {},
    async deleteProject() {},
    emit(e: SyncEvent) {
      if (e.type === "status") f.status = e.status;
      listeners.forEach((l) => l(e));
    },
  };
  return f;
}

function setup() {
  const sync = fakeSync();
  let t = 1_000_000;
  const toasts: string[] = [];
  const names: Record<string, string> = { a: "Spice rack", b: "Kitchen cutlery" };
  const s = accountState(sync, { now: () => t, nameOf: (id) => names[id], toast: (text) => toasts.push(text) });
  let changes = 0;
  s.store.subscribe(() => changes++);
  return { sync, s, toasts, tick: (ms: number) => (t += ms), changes: () => changes };
}

describe("accountState: the Home header's account and sync status (#323)", () => {
  it("signed out: no account", () => {
    const { s } = setup();
    expect(s.view.account).toBeNull();
  });

  it("signed in: initials, and the status in the tooltip and the menu", () => {
    const { s, sync, tick } = setup();
    s.signedIn(sam, false);
    expect(s.view.initials).toBe("SR");
    sync.emit({ type: "status", status: "syncing" });
    expect(s.status()).toEqual({ status: "syncing", tip: "Syncing…", menu: "Syncing…" });
    sync.emit({ type: "status", status: "synced" });
    expect(s.status()).toEqual({ status: "synced", tip: "Synced · just now", menu: "Synced just now" });
    tick(5 * 60_000);
    expect(s.status().tip).toBe("Synced · 5 min ago");
    sync.emit({ type: "status", status: "offline" });
    expect(s.status()).toEqual({ status: "offline", tip: "Offline · changes sync when you’re back", menu: "Offline · changes sync when you’re back" });
  });

  it("initials come from the email when there's no name", () => {
    const { s } = setup();
    s.signedIn({ ...sam, name: null }, false);
    expect(s.view.initials).toBe("S");
  });

  it("a session ending on the server signs the header out", () => {
    const { s, sync } = setup();
    s.signedIn(sam, false);
    sync.emit({ type: "status", status: "signed-out" });
    expect(s.view.account).toBeNull();
  });
});

describe("accountState: first sign-in (#323)", () => {
  it("shows the upload as it goes, then the designs left Not synced until dismissed", () => {
    const { s, sync } = setup();
    s.signedIn(sam, true);
    sync.emit({ type: "status", status: "syncing" });
    sync.emit({ type: "uploading", done: 0, total: 20 });
    sync.emit({ type: "uploading", done: 7, total: 20 });
    expect(s.view.upload).toEqual({ done: 7, total: 20 });
    sync.count = 20;
    sync.held = new Set(["x", "y", "z"]);
    sync.emit({ type: "status", status: "synced" });
    expect(s.view.upload).toBeNull();
    expect(s.view.result).toEqual({ synced: 20, left: 3 });
    sync.emit({ type: "status", status: "syncing" });
    sync.emit({ type: "status", status: "synced" });
    expect(s.view.result).toEqual({ synced: 20, left: 3 });
    s.dismissResult();
    expect(s.view.result).toBeNull();
  });

  it("the result's counts follow the designs left Not synced, and it goes when none are (#540)", () => {
    const { s, sync } = setup();
    s.signedIn(sam, true);
    sync.count = 9;
    sync.held = new Set(["x", "y"]);
    sync.emit({ type: "status", status: "synced" });
    expect(s.view.result).toEqual({ synced: 9, left: 2 });
    // One turned on (or moved into a project) uploads on the next pass.
    sync.count = 10;
    sync.held = new Set(["y"]);
    sync.emit({ type: "not-synced", ids: ["y"] });
    expect(s.view.result).toEqual({ synced: 10, left: 1 });
    // The other is deleted.
    sync.held = new Set();
    sync.emit({ type: "designs-changed" });
    expect(s.view.result).toBeNull();
    sync.held = new Set(["z"]);
    sync.emit({ type: "not-synced", ids: ["z"] });
    expect(s.view.result).toBeNull();
  });

  it("no result line when every design fit", () => {
    const { s, sync } = setup();
    s.signedIn(sam, true);
    sync.emit({ type: "uploading", done: 2, total: 2 });
    sync.count = 2;
    sync.emit({ type: "status", status: "synced" });
    expect(s.view.result).toBeNull();
  });

  it("an app that opens signed in shows no upload bar", () => {
    const { s, sync } = setup();
    s.signedIn(sam, false);
    sync.emit({ type: "uploading", done: 0, total: 1 });
    expect(s.view.upload).toBeNull();
  });
});

describe("accountState: Not synced (#323)", () => {
  it("says why a design is Not synced", () => {
    const { s, sync } = setup();
    sync.held = new Set(["a"]);
    expect(s.notSynced("a")).toBe("Signed out · syncs when you sign in");
    expect(s.notSynced("b")).toBeNull();
    s.signedIn(sam, false);
    expect(s.notSynced("a")).toBe("Not uploaded · tries again on the next pass");
    sync.large = new Set(["b"]);
    expect(s.notSynced("b")).toBe("Over 256 KB · too large to sync");
  });

  it("a Not synced design that uploads later is toasted by name", () => {
    const { s, sync, toasts } = setup();
    s.signedIn(sam, false);
    sync.held = new Set(["a"]);
    sync.emit({ type: "status", status: "synced" });
    sync.emit({ type: "synced", id: "a" });
    sync.emit({ type: "synced", id: "b" });
    expect(toasts).toEqual(["“Spice rack” synced"]);
  });

  it("no toast for designs kept at sign-out that upload when the app opens", () => {
    const { s, sync, toasts } = setup();
    sync.held = new Set(["a"]);
    s.signedIn(sam, false);
    sync.emit({ type: "status", status: "syncing" });
    sync.emit({ type: "synced", id: "a" });
    expect(toasts).toEqual([]);
  });

  it("tells listeners when what it shows changes", () => {
    const { s, sync, changes } = setup();
    s.signedIn(sam, false);
    const before = changes();
    sync.emit({ type: "not-synced", ids: ["a"] });
    expect(changes()).toBeGreaterThan(before);
  });
});

describe("accountState: the Sync item in a design's menu (#379)", () => {
  it("is not there signed out", () => {
    const { s } = setup();
    expect(s.syncItem("a")).toBeNull();
  });

  it("is checked for a synced design, and can be turned off", () => {
    const { s } = setup();
    s.signedIn(sam, false);
    expect(s.syncItem("a")).toEqual({ on: true, blocked: null });
  });

  it("can turn on a design turned off, however many designs the account holds", () => {
    const { s, sync } = setup();
    s.signedIn(sam, false);
    sync.count = 500;
    sync.held.add("a");
    sync.off.add("a");
    expect(s.syncItem("a")).toEqual({ on: false, blocked: null });
    expect(s.notSynced("a")).toBe("Sync off · turned off for this design");
  });

  it("can't turn on only when the design is over 256 KB", () => {
    const { s, sync } = setup();
    s.signedIn(sam, false);
    sync.count = 500;
    sync.held.add("a");
    expect(s.syncItem("a")?.blocked).toBeNull();
    sync.large.add("b");
    expect(s.syncItem("b")?.blocked).toBe("Over 256 KB");
  });

  it("passes the toggle to sync", async () => {
    const { s, sync } = setup();
    s.signedIn(sam, false);
    await s.setSyncOn("a", false);
    expect(sync.turned).toEqual([["a", false]]);
  });
});
