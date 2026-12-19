import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS, type UserDefaults } from "../src/core/index.js";
import { createHome, type HomeDeps, type SavedDesign } from "../src/app/home.js";
import { createRouter } from "../src/app/router.js";

// The guide's pages, which the build puts in (vite.config.ts): none needed here.
vi.hoisted(() => Object.assign(globalThis, { __GUIDE__: [] }));

const row = (id: string): SavedDesign => ({ id, name: id, modified: 1 });
const settle = () => new Promise((r) => setTimeout(r));

function home(over: Partial<HomeDeps> = {}) {
  const lists: SavedDesign[][] = [];
  const saved: UserDefaults[] = [];
  let next: SavedDesign[] = [];
  const deps: HomeDeps = {
    host: true,
    intro: false,
    list: async () => (lists.push(next), next),
    saveDefaults: (d) => void saved.push(d),
    create() {},
    open() {},
    openFile() {},
    read: async () => {
      throw new Error("no plans in these tests");
    },
    rename: async () => {},
    duplicate: async () => {},
    remove: async () => {},
    router: createRouter(false),
    toast() {},
    ...over,
  };
  const h = createHome(deps);
  return { h, lists, saved, router: deps.router, listNext: (l: SavedDesign[]) => (next = l) };
}

beforeEach(() => {
  vi.stubGlobal("location", { pathname: "/", hash: "" });
});

describe("Home lists its designs itself (#438)", () => {
  it("lists them again as it comes back from the Editor", async () => {
    const { h, lists, router, listNext } = home();
    router.go({ view: "design", id: "a" });
    await settle();
    expect(lists).toHaveLength(0);
    listNext([row("a"), row("b")]);
    router.go({ view: "home" });
    await settle();
    expect(lists).toHaveLength(1);
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["a", "b"]);
  });

  it("keeps the names current while the Editor shows, when sync changed the designs", async () => {
    const { h, lists, router, listNext } = home();
    router.go({ view: "design", id: "a" });
    listNext([row("synced")]);
    h.designsChanged();
    await settle();
    expect(lists).toHaveLength(1);
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["synced"]);
  });

  it("shows the designs it's given at once, before the first listing", () => {
    const { h } = home({ initial: [row("a")] });
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["a"]);
  });

  it("lists them again when sync changed them while Home shows", async () => {
    const { h, lists, listNext } = home();
    listNext([row("a")]);
    h.designsChanged();
    await settle();
    expect(lists).toHaveLength(1);
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["a"]);
  });

  it("lists them again after a row's rename, duplicate or delete is done", async () => {
    let done = () => {};
    const { h, lists, listNext } = home({ rename: () => new Promise<void>((r) => (done = r)) });
    listNext([row("renamed")]);
    h.designActions.rename("a", "renamed");
    await settle();
    expect(lists).toHaveLength(0);
    done();
    await settle();
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["renamed"]);
  });

  it("drops a listing older than one already shown", async () => {
    const answers: ((l: SavedDesign[]) => void)[] = [];
    const { h } = home({ list: () => new Promise((r) => answers.push(r)) });
    const first = h.reloadDesigns();
    const second = h.reloadDesigns();
    answers[1]([row("new")]);
    await second;
    answers[0]([row("old")]);
    await first;
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["new"]);
  });

  it("shows an older listing when a newer one fails", async () => {
    const answers: { ok(l: SavedDesign[]): void; fail(e: Error): void }[] = [];
    const { h } = home({ list: () => new Promise((ok, fail) => answers.push({ ok, fail })) });
    const first = h.reloadDesigns();
    const second = h.reloadDesigns();
    answers[1].fail(new Error("offline"));
    await second;
    answers[0].ok([row("renamed")]);
    await first;
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["renamed"]);
  });

  it("lists them again after a row's action that failed", async () => {
    const toast = vi.fn();
    const { h, lists } = home({ toast, remove: () => Promise.reject(new Error("locked")) });
    h.designActions.remove("a");
    await settle();
    expect(toast).toHaveBeenCalledWith("locked", "err");
    expect(lists).toHaveLength(1);
  });

  it("keeps the designs it shows when a listing fails, and says so", async () => {
    const toast = vi.fn();
    let fail = false;
    const { h } = home({ toast, list: async () => (fail ? Promise.reject(new Error("offline")) : [row("a")]) });
    await h.reloadDesigns();
    fail = true;
    await h.reloadDesigns();
    expect(h.store.get().designs.map((d) => d.id)).toEqual(["a"]);
    expect(toast).toHaveBeenCalledWith("Could not list designs: offline", "err");
  });
});

describe("Home keeps the defaults for new designs (#438)", () => {
  it("saves a typed size without drawing Settings' form again; a pick draws it again", () => {
    const { h, saved } = home();
    const key = h.store.get().settingsKey;
    h.settings.onType((x) => (x.wall = 2), false);
    expect(h.store.get().defaults.wall).toBe(2);
    expect(h.store.get().settingsKey).toBe(key);
    h.settings.onPick((x) => (x.wall = 3));
    expect(h.store.get().settingsKey).toBe(key + 1);
    expect(saved.map((d) => d.wall)).toEqual([2, 3]);
  });

  it("shows the defaults read as the app starts without saving them again", () => {
    const { h, saved } = home();
    h.defaultsLoaded({ ...structuredClone(DEFAULTS), wall: 4 } as UserDefaults);
    expect(h.store.get().defaults.wall).toBe(4);
    expect(saved).toEqual([]);
  });
});
