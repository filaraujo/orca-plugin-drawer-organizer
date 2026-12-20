import { describe, expect, it } from "vitest";
import { followPulls } from "../../src/app/followpulls.js";
import { createSync, type SyncEvent } from "../../src/app/sync.js";
import { createWebHost } from "../../src/web/host.js";
import { purgeTombstones } from "../../src/worker/designs.js";
import { DAY, harness, person } from "./harness.js";

const ada = person("google", "ada@x.test");
const text = (name: string, note = "") => JSON.stringify({ schemaVersion: 1, name, note }, null, 2) + "\n";

/** Stands in for the Python plugin's design storage, so a machine can run as Orca's tab; it holds `room` designs. */
function fakePlugin(now: () => number, room = Infinity) {
  const files = new Map<string, { text: string; modified: number }>();
  let n = 0;
  return async (msg: Record<string, any>): Promise<unknown> => {
    switch (msg.type) {
      case "listDesigns":
        return [...files].map(([id, f]) => ({ id, name: JSON.parse(f.text).name, modified: f.modified })).sort((a, b) => b.modified - a.modified);
      case "readDesign": {
        const f = files.get(msg.designId);
        if (!f) throw new Error("No such design");
        return { id: msg.designId, text: f.text };
      }
      case "writeDesign": {
        if (!msg.designId && files.size >= room) throw new Error("Too many saved designs");
        const id = msg.designId ?? `p${++n}`;
        files.set(id, { text: msg.text, modified: now() });
        return { id };
      }
      case "deleteDesign":
        files.delete(msg.designId);
        return null;
      case "getDefaults":
        return {};
      case "setDefaults":
        return null;
    }
    throw new Error(`unexpected ${msg.type}`);
  };
}

/** One lock per machine, shared by its tabs: a Web Lock (Node 22 has none), as `createSync` takes it. */
function mutex() {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const next = tail.then(fn);
    tail = next.catch(() => {});
    return next;
  };
}

/** One server, and machines that each have their own host storage, browser cookies and sync engine. */
function world() {
  const h = harness();
  let t = 1_000;
  const now = () => (t += 10);

  async function machine({ orca = false, room, signIn = true, beforePass }: { orca?: boolean; room?: number; signIn?: boolean; beforePass?: () => Promise<void> } = {}) {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const host = createWebHost({ store, download() {}, pickFile: async () => null, now, plugin: orca ? fakePlugin(now, room) : undefined });
    const call = (type: string, payload: Record<string, unknown> = {}) => host.handle({ type, ...payload });
    const browser = h.browser();
    /**
     * `putsLeft`: the network drops after this many more uploads. `loseReply`: the next upload
     * reaches the server, then the network drops before its reply arrives. `fail`: the next request
     * whose path ends with it gets this status instead of reaching the server.
     */
    const net: { offline: boolean; putsLeft?: number; loseReply?: boolean; fail?: { path: string; status: number } } = { offline: false };
    /** What the engine asked the server, as "GET /api/designs 304". */
    const requests: string[] = [];
    const holds: { path: string; replied: boolean; reached: () => void; released: Promise<void> }[] = [];
    const held = async (path: string, replied: boolean) => {
      const i = holds.findIndex((x) => path.endsWith(x.path) && x.replied === replied);
      if (i < 0) return;
      const [x] = holds.splice(i, 1);
      x.reached();
      await x.released;
    };
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      await held(String(input), false);
      if (init?.method === "PUT" && net.putsLeft !== undefined && net.putsLeft-- <= 0) net.offline = true;
      if (net.offline) throw new TypeError("Failed to fetch");
      if (net.fail && String(input).endsWith(net.fail.path)) {
        const { status } = net.fail;
        net.fail = undefined;
        requests.push(`${init?.method ?? "GET"} ${String(input)} ${status}`);
        return new Response(null, { status });
      }
      const res = await browser.fetch(String(input), init);
      if (init?.method === "PUT" && net.loseReply) {
        net.loseReply = false;
        net.offline = true;
        throw new TypeError("Failed to fetch");
      }
      requests.push(`${init?.method ?? "GET"} ${String(input)} ${res.status}`);
      await held(String(input), true);
      return res;
    }) as typeof globalThis.fetch;
    const sent: string[] = [];
    const lock = mutex();
    const sync = createSync({ host: (type, payload) => (sent.push(type), call(type, payload)), fetch, storage: store, debounceMs: 0, beforePass, lock });
    const events: SyncEvent[] = [];
    sync.on((e) => events.push(e));

    const m = {
      sync,
      browser,
      events,
      net,
      requests,
      sent,
      call,
      store,
      /**
       * Holds the next request whose path ends with `path` until `release()`; `reached` resolves once
       * it's held. It waits before reaching the server, or with `replied`, after the server answered
       * (a request that fails before then isn't held).
       */
      hold(path: string, { replied = false } = {}) {
        let reached!: () => void;
        let release!: () => void;
        const r = new Promise<void>((res) => (reached = res));
        holds.push({ path, replied, reached, released: new Promise<void>((res) => (release = res)) });
        return { reached: r, release };
      },
      /** The app opening again with the browser's session, if it still has one. */
      async open() {
        const res = await browser.fetch("/api/me");
        if (res.status === 200) await sync.start(((await res.json()) as { account: { id: string } }).account.id);
        return res.status === 200;
      },
      async signIn() {
        await h.signIn(browser, ada);
        const me = (await (await browser.fetch("/api/me")).json()) as { account: { id: string } };
        await sync.start(me.account.id, "sign-in");
      },
      async save(name: string, id: string | null = null, note = "") {
        const res = (await call("writeDesign", { designId: id, text: text(name, note) })) as { id: string };
        return res.id;
      },
      async remove(id: string) {
        await call("deleteDesign", { designId: id });
      },
      async list() {
        return (await call("listDesigns")) as { id: string; name: string; modified: number }[];
      },
      async names() {
        return (await m.list()).map((d) => d.name).sort();
      },
      async read(id: string) {
        return JSON.parse(((await call("readDesign", { designId: id })) as { text: string }).text) as { name: string; note: string };
      },
      async idOf(name: string) {
        return (await m.list()).find((d) => d.name === name)!.id;
      },
      /** Another tab of the app on this machine: its own sync engine over the same storage and session. */
      async tab() {
        const sync = createSync({ host: call, fetch, storage: store, debounceMs: 0, lock });
        const me = (await (await browser.fetch("/api/me")).json()) as { account: { id: string } };
        await sync.start(me.account.id);
        return sync;
      },
    };
    if (signIn) await m.signIn();
    return m;
  }

  return { h, machine };
}

describe("design sync", () => {
  it("uploads on first sign-in and pulls on another machine when it opens", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    await a.save("Kitchen");
    await a.save("Desk");
    await a.signIn();
    expect(a.sync.status).toBe("synced");

    const b = await w.machine({ orca: true });
    expect(await b.names()).toEqual(["Desk", "Kitchen"]);
    expect(b.sync.status).toBe("synced");
    expect(b.events).toContainEqual({ type: "designs-changed" });
  });

  it("pushes after a save, and the other machine pulls the edit", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine({ orca: true });

    await a.save("Kitchen", id, "deeper");
    await a.sync.sync();
    expect(a.events).toContainEqual({ type: "synced", id });

    await b.sync.sync();
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "deeper" });
  });

  it("pushes on its own after changed()", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    a.sync.changed();
    await a.sync.idle();
    const b = await w.machine();
    expect(await b.names()).toEqual(["Kitchen"]);
  });

  it("uploads every design on first sign-in, however many there are (#398)", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    for (let i = 0; i < 22; i++) await a.save(`D${i}`);
    await a.signIn();

    expect([...a.sync.notSynced()]).toEqual([]);
    expect(a.sync.count).toBe(22);
    const b = await w.machine();
    expect((await b.list()).length).toBe(22);
  });

  it("a plugin that holds fewer designs than the account still pushes its own edits (#398)", async () => {
    const w = world();
    const a = await w.machine();
    for (let i = 0; i < 4; i++) await a.save(`D${i}`);
    await a.sync.sync();

    const b = await w.machine({ orca: true, room: 2 });
    expect((await b.list()).length).toBe(2);
    expect(b.sync.status).toBe("synced");
    const [mine] = await b.list();
    await b.save(mine.name, mine.id, "edited on b");
    await b.sync.sync();
    expect(b.sync.status).toBe("synced");

    await a.sync.sync();
    expect(await a.read(await a.idOf(mine.name))).toMatchObject({ note: "edited on b" });
  });

  describe("turning sync off and on for one design (#379)", () => {
    it("off removes it from the account and every other machine, and keeps it here, Not synced", async () => {
      const w = world();
      const a = await w.machine();
      const id = await a.save("Kitchen");
      await a.save("Desk");
      await a.sync.sync();
      const b = await w.machine();
      expect(await b.names()).toEqual(["Desk", "Kitchen"]);

      await a.sync.setSyncOn(id, false);
      expect(await a.names()).toEqual(["Desk", "Kitchen"]);
      expect(a.sync.isSyncOff(id)).toBe(true);
      expect(a.sync.isNotSynced(id)).toBe(true);
      expect(a.sync.count).toBe(1);

      await b.sync.sync();
      expect(await b.names()).toEqual(["Desk"]);
      await a.sync.sync();
      expect(a.sync.count).toBe(1);
      expect(a.sync.isNotSynced(id)).toBe(true);
    });

    it("on uploads it on the next pass", async () => {
      const w = world();
      const a = await w.machine();
      const id = await a.save("Kitchen");
      await a.sync.sync();
      await a.sync.setSyncOn(id, false);
      await a.sync.setSyncOn(id, true);
      expect(a.sync.isSyncOff(id)).toBe(false);
      expect(a.sync.isNotSynced(id)).toBe(false);
      const b = await w.machine();
      expect(await b.names()).toEqual(["Kitchen"]);
    });

    it("off while offline leaves the account once back", async () => {
      const w = world();
      const a = await w.machine();
      const id = await a.save("Kitchen");
      await a.sync.sync();
      a.net.offline = true;
      await a.sync.setSyncOn(id, false);
      expect(a.sync.isNotSynced(id)).toBe(true);
      a.net.offline = false;
      await a.sync.sync();
      const b = await w.machine();
      expect(await b.names()).toEqual([]);
      expect(await a.names()).toEqual(["Kitchen"]);
    });

    it("is remembered across a reopen and a sign-out", async () => {
      const w = world();
      const a = await w.machine();
      const id = await a.save("Kitchen");
      await a.sync.sync();
      await a.sync.setSyncOn(id, false);
      await a.sync.signOut();
      expect(await a.names()).toEqual(["Kitchen"]);
      await a.signIn();
      expect(a.sync.isSyncOff(id)).toBe(true);
      expect((await w.machine()).sync.count).toBe(0);
    });
  });

  it("keeps both copies when a design changed on two machines; the newer keeps the name", async () => {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine({ orca: true });
    const bid = await b.idOf("Kitchen");

    await a.save("Kitchen", aid, "from a");
    await b.save("Kitchen", bid, "from b");
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();

    for (const m of [a, b]) {
      expect(await m.names()).toEqual(["Kitchen", "Kitchen (conflict)"]);
      expect(await m.read(await m.idOf("Kitchen"))).toMatchObject({ note: "from b" });
      expect(await m.read(await m.idOf("Kitchen (conflict)"))).toMatchObject({ note: "from a" });
    }
    expect(b.events).toContainEqual({ type: "conflict", id: bid, copyId: await b.idOf("Kitchen (conflict)") });
  });

  it("makes no conflict copy when both machines made the same edit (#392)", async () => {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    const bid = await b.idOf("Kitchen");

    await a.save("Kitchen", aid, "same");
    await b.save("Kitchen", bid, "same");
    await a.sync.sync();
    await b.sync.sync();
    await a.sync.sync();

    for (const m of [a, b]) {
      expect(await m.names()).toEqual(["Kitchen"]);
      expect(await m.read(await m.idOf("Kitchen"))).toMatchObject({ note: "same" });
    }
    expect(b.events.some((e) => e.type === "conflict")).toBe(false);
    b.requests.length = 0;
    await b.sync.sync();
    expect(b.requests.filter((r) => r.startsWith("PUT"))).toEqual([]);
  });

  it("uploads a design once with two tabs open, one after the other (#392)", async () => {
    const w = world();
    const a = await w.machine();
    const tab = await a.tab();

    await a.save("Kitchen");
    await a.sync.sync();
    await tab.sync();
    await a.sync.sync();

    const b = await w.machine();
    expect(await b.names()).toEqual(["Kitchen"]);
    expect(await a.names()).toEqual(["Kitchen"]);
  });

  it("uploads a design once with two tabs syncing at the same time (#392)", async () => {
    const w = world();
    const a = await w.machine();
    const tab = await a.tab();

    await a.save("Kitchen");
    await Promise.all([a.sync.sync(), tab.sync()]);

    const b = await w.machine();
    expect(await b.names()).toEqual(["Kitchen"]);
  });

  it("makes no conflict copies when two tabs edit in turn (#392)", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    const tab = await a.tab();

    for (const [i, s] of [a.sync, tab, a.sync, tab].entries()) {
      await a.save("Kitchen", id, `edit ${i}`);
      await s.sync();
    }
    await a.sync.sync();

    const b = await w.machine();
    expect(await a.names()).toEqual(["Kitchen"]);
    expect(await b.names()).toEqual(["Kitchen"]);
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "edit 3" });
  });

  it("keeps the uploads a pass made before the network dropped", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    await a.save("Desk");
    a.net.putsLeft = 1;
    await a.sync.sync();
    expect(a.sync.status).toBe("offline");
    a.net.offline = false;
    a.net.putsLeft = undefined;
    await a.sync.sync();

    const b = await w.machine();
    expect(await b.names()).toEqual(["Desk", "Kitchen"]);
  });

  it("uploads a new design once when the reply to its upload was lost (#395)", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    a.net.loseReply = true;
    await a.sync.sync();
    expect(a.sync.status).toBe("offline");
    a.net.offline = false;
    await a.sync.sync();

    const b = await w.machine();
    for (const m of [a, b]) expect(await m.names()).toEqual(["Kitchen"]);
    expect(a.sync.isNotSynced(await a.idOf("Kitchen"))).toBe(false);
  });

  it("pushes an edit made after the reply to a new design's upload was lost (#395)", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    a.net.loseReply = true;
    await a.sync.sync();
    a.net.offline = false;
    await a.save("Kitchen", id, "edited");
    await a.sync.sync();

    const b = await w.machine();
    for (const m of [a, b]) {
      expect(await m.names()).toEqual(["Kitchen"]);
      expect(await m.read(await m.idOf("Kitchen"))).toMatchObject({ note: "edited" });
    }
  });

  it("keeps a design at an offline sign-out when the reply to its upload was lost (#395)", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    a.net.loseReply = true;
    await a.sync.sync();
    await a.sync.signOut();

    expect(await a.names()).toEqual(["Kitchen"]);
    expect(a.sync.isNotSynced(id)).toBe(true);
  });

  it("keeps the local copy under its name when it is the newer one", async () => {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    const bid = await b.idOf("Kitchen");

    await b.save("Kitchen", bid, "older, from b");
    await b.sync.sync();
    await a.save("Kitchen", aid, "newer, from a");
    a.net.offline = true;
    await a.sync.sync();
    a.net.offline = false;
    await a.sync.sync();

    expect(await a.read(aid)).toMatchObject({ name: "Kitchen", note: "newer, from a" });
    expect(await a.read(await a.idOf("Kitchen (conflict)"))).toMatchObject({ note: "older, from b" });
    await b.sync.sync();
    expect(await b.read(bid)).toMatchObject({ note: "newer, from a" });
  });

  it("syncs a delete to every machine", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.save("Desk");
    await a.sync.sync();
    const b = await w.machine({ orca: true });

    await a.remove(id);
    await a.sync.sync();
    await b.sync.sync();
    expect(await b.names()).toEqual(["Desk"]);

    const c = await w.machine();
    expect(await c.names()).toEqual(["Desk"]);
  });

  it("goes offline without losing edits, and pushes them when back", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();

    a.net.offline = true;
    await a.save("Kitchen", id, "offline edit");
    await a.sync.sync();
    expect(a.sync.status).toBe("offline");
    expect(a.events).toContainEqual({ type: "status", status: "offline" });

    a.net.offline = false;
    await a.sync.sync();
    expect(a.sync.status).toBe("synced");
    const b = await w.machine();
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "offline edit" });
  });

  it("is offline when the app opens without a network, as the account last signed in", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    a.net.offline = true;
    const reopened = createSync({ host: (type, p) => a.call(type, p), fetch: () => Promise.reject(new TypeError("Failed to fetch")), storage: a.store });
    await reopened.start();
    expect(reopened.status).toBe("offline");

    await a.sync.signOut();
    const afterSignOut = createSync({ host: (type, p) => a.call(type, p), storage: a.store });
    await afterSignOut.start();
    expect(afterSignOut.status).toBe("signed-out");
  });

  it("signs out after pushing pending edits, then removes synced designs from the machine", async () => {
    const w = world();
    const a = await w.machine();
    const kitchen = await a.save("Kitchen");
    await a.sync.sync();
    await a.save("Kitchen", kitchen, "pending edit");

    await a.sync.signOut();
    expect(await a.list()).toEqual([]);
    expect(a.sync.status).toBe("signed-out");

    const b = await w.machine();
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "pending edit" });
  });

  it("keeps never-synced and unpushed designs on sign-out, marked Not synced, and brings the rest back on sign-in", async () => {
    const w = world();
    const a = await w.machine();
    for (let i = 0; i < 5; i++) await a.save(`D${i}`);
    await a.sync.sync();
    const edited = await a.idOf("D3");

    a.net.offline = true;
    const fresh = await a.save("New");
    await a.save("D3", edited, "unpushed");
    await a.sync.signOut();
    expect(await a.names()).toEqual(["D3", "New"]);
    expect(a.sync.status).toBe("signed-out");
    expect(a.sync.isNotSynced(fresh)).toBe(true);
    expect(a.sync.isNotSynced(edited)).toBe(true);

    a.net.offline = false;
    await a.signIn();
    expect((await a.list()).length).toBe(6);
    expect(await a.read(await a.idOf("D3"))).toMatchObject({ note: "unpushed" });
    expect(await a.names()).not.toContain("D3 (conflict)");
    expect(a.sync.isNotSynced(await a.idOf("New"))).toBe(false);
  });

  it("ends the session on the next open when sign-out couldn't reach the server", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    await a.sync.sync();
    a.net.offline = true;
    await a.sync.signOut();
    expect(await a.names()).toEqual([]);

    a.net.offline = false;
    expect(await a.open()).toBe(true);
    expect(a.sync.status).toBe("signed-out");
    expect(await a.names()).toEqual([]);
    expect(await a.open()).toBe(false);
  });

  it("tells the app which local designs a pull replaced", async () => {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    const bid = await b.idOf("Kitchen");

    await a.save("Kitchen", aid, "deeper");
    await a.sync.sync();
    await b.sync.sync();
    expect(b.events).toContainEqual({ type: "replaced", id: bid });
  });

  it("saves the editor's unsaved edits before pulling, so a design edited on both machines keeps both copies", async () => {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    let unsaved: (() => Promise<unknown>) | null = null;
    const b = await w.machine({ beforePass: async () => void (await unsaved?.(), (unsaved = null)) });
    const bid = await b.idOf("Kitchen");

    await a.save("Kitchen", aid, "from a");
    await a.sync.sync();
    unsaved = () => b.save("Kitchen", bid, "unsaved in b");
    await b.sync.sync();

    expect(await b.names()).toEqual(["Kitchen", "Kitchen (conflict)"]);
    expect(await b.read(bid)).toMatchObject({ note: "unsaved in b" });
    expect(await b.read(await b.idOf("Kitchen (conflict)"))).toMatchObject({ note: "from a" });
    expect(b.events).not.toContainEqual({ type: "replaced", id: bid });
  });

  it("reports the first sign-in's upload as it goes, and how many designs the account holds", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    for (let i = 0; i < 22; i++) await a.save(`D${i}`);
    await a.signIn();

    const up = a.events.filter((e) => e.type === "uploading");
    expect(up[0]).toEqual({ type: "uploading", done: 0, total: 22 });
    expect(up.at(-1)).toEqual({ type: "uploading", done: 22, total: 22 });
    expect(up).toHaveLength(23);
    expect(a.sync.count).toBe(22);
  });

  it("leaves defaults for new designs on the machine", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    await a.save("Kitchen");
    await a.signIn();
    await a.sync.signOut();
    expect(a.sent.length).toBeGreaterThan(0);
    expect(a.sent.filter((t) => !["listDesigns", "readDesign", "writeDesign", "deleteDesign"].includes(t))).toEqual([]);
  });
});

/** The Editor as `followPulls` sees it: one open design, edits that autosave later, and a reload. */
function openIn(m: { save(name: string, id: string | null, note?: string): Promise<string>; read(id: string): Promise<{ name: string; note: string }> }, id: string) {
  let unsaved: string | null = null;
  const e = {
    shown: null as { name: string; note: string } | null,
    reloads: 0,
    currentId: () => id,
    edit: (note: string) => void (unsaved = note),
    async flush() {
      if (unsaved === null || !e.shown) return;
      await m.save(e.shown.name, id, unsaved);
      e.shown = { ...e.shown, note: unsaved };
      unsaved = null;
    },
    async reload(at: string) {
      unsaved = null;
      e.shown = await m.read(at);
      e.reloads++;
    },
  };
  return e;
}

describe("signed out from another device (#338)", () => {
  /** Machine `by` signs `target` out from Settings › Devices. */
  async function signOutFrom(by: { browser: { fetch(p: string, i?: RequestInit): Promise<Response> } }, target: typeof by) {
    const id = async (b: typeof by) =>
      ((await (await b.browser.fetch("/api/sessions")).json()) as { sessions: { id: string; current: boolean }[] }).sessions.find((s) => s.current)!.id;
    const res = await by.browser.fetch(`/api/sessions/${await id(target)}`, { method: "DELETE" });
    expect(res.status).toBe(204);
  }

  async function threeDesigns(a: Awaited<ReturnType<ReturnType<typeof world>["machine"]>>) {
    const kitchen = await a.save("Kitchen");
    const desk = await a.save("Desk");
    await a.sync.sync();
    a.net.offline = true;
    await a.save("Desk", desk, "unpushed");
    const shed = await a.save("Shed");
    await a.sync.sync();
    a.net.offline = false;
    return { kitchen, desk, shed };
  }

  it("runs the normal sign-out on its next sync, without pushing first", async () => {
    const w = world();
    const a = await w.machine();
    const b = await w.machine();
    const { desk, shed } = await threeDesigns(a);

    await signOutFrom(b, a);
    a.requests.length = 0;
    await a.sync.sync();

    expect(a.requests).toEqual(["GET /api/designs 401"]);
    expect(a.sync.status).toBe("signed-out");
    expect(await a.names()).toEqual(["Desk", "Shed"]);
    expect(a.sync.isNotSynced(desk)).toBe(true);
    expect(a.sync.isNotSynced(shed)).toBe(true);
    expect(a.events).toContainEqual({ type: "status", status: "signed-out" });
    await b.sync.sync();
    expect(await b.read(await b.idOf("Desk"))).toMatchObject({ note: "" });
  });

  it("runs it when the app opens and the session is gone", async () => {
    const w = world();
    const a = await w.machine();
    const b = await w.machine();
    const { desk, shed } = await threeDesigns(a);

    await signOutFrom(b, a);
    expect(await a.open()).toBe(false);
    const reopened = createSync({ host: (type, p) => a.call(type, p), fetch: () => Promise.reject(new Error("no requests")), storage: a.store });
    await reopened.sessionEnded();

    expect(await a.names()).toEqual(["Desk", "Shed"]);
    expect(reopened.isNotSynced(desk)).toBe(true);
    expect(reopened.isNotSynced(shed)).toBe(true);
    expect(reopened.status).toBe("signed-out");

    await a.signIn();
    expect(await a.read(await a.idOf("Desk"))).toMatchObject({ note: "unpushed" });
    expect(await a.names()).not.toContain("Desk (conflict)");
  });

  it("does nothing on open when no account was signed in here", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    await a.save("Kitchen");
    await a.sync.sessionEnded();
    expect(await a.names()).toEqual(["Kitchen"]);
    expect(a.sync.isNotSynced(await a.idOf("Kitchen"))).toBe(false);
  });
});

describe("pulling while the app is open (#337)", () => {
  it("shows a change made on machine A on machine B without a reopen", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    await b.sync.poll(); // settles the change marker after b's own open

    await a.save("Kitchen", id, "deeper");
    await a.sync.sync();
    await a.save("Desk");
    await a.sync.sync();
    b.events.length = 0;
    await b.sync.poll();
    expect(await b.names()).toEqual(["Desk", "Kitchen"]);
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "deeper" });
    expect(b.events).toContainEqual({ type: "designs-changed" });
  });

  it("sees a delete made on machine A", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    await b.sync.poll();
    await a.remove(id);
    await a.sync.sync();
    await b.sync.poll();
    expect(await b.names()).toEqual([]);
  });

  it("costs one small request, and no syncing status, when the account hasn't changed", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    await a.sync.sync();
    await a.sync.poll(); // the pass above pushed, so this one reads the index once more
    a.requests.length = 0;
    a.events.length = 0;
    a.sent.length = 0;

    await a.sync.poll();
    expect(a.requests).toEqual(["GET /api/designs 304"]);
    expect(a.sent).toEqual([]);
    expect(a.events).toEqual([{ type: "status", status: "synced" }]);
  });

  it("doesn't show syncing for a background pull that brings changes", async () => {
    const w = world();
    const a = await w.machine();
    const b = await w.machine();
    await a.save("Kitchen");
    await a.sync.sync();
    b.events.length = 0;
    await b.sync.poll();
    expect(await b.names()).toEqual(["Kitchen"]);
    expect(b.events).not.toContainEqual({ type: "status", status: "syncing" });
  });

  it("skips a pull while a pass is running or a save is waiting to push", async () => {
    const w = world();
    const a = await w.machine();
    a.requests.length = 0;
    const pass = a.sync.sync();
    await a.sync.poll();
    await pass;
    a.sync.changed();
    await a.sync.poll();
    await a.sync.idle();
    expect(a.requests.filter((r) => r.startsWith("GET /api/designs ")).length).toBe(2);
  });

  it("keeps both copies when a focus pull lands during a save of a design edited on the other machine", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    const b = await w.machine();
    await b.sync.poll();
    const bid = await b.idOf("Kitchen");

    await a.save("Kitchen", id, "from a");
    await a.sync.sync();
    await b.save("Kitchen", bid, "from b");
    b.sync.changed();
    await b.sync.poll(); // the focus pull: the save's push is waiting, so this one is skipped
    await b.sync.idle();
    expect(await b.names()).toEqual(["Kitchen", "Kitchen (conflict)"]);
    expect(b.events.some((e) => e.type === "conflict")).toBe(true);
  });

  it("goes offline quietly, and pulls what it missed once back", async () => {
    const w = world();
    const a = await w.machine();
    const b = await w.machine();
    await b.sync.poll();
    b.net.offline = true;
    await a.save("Kitchen");
    await a.sync.sync();

    await b.sync.poll();
    expect(b.sync.status).toBe("offline");
    expect(await b.names()).toEqual([]);

    b.net.offline = false;
    await b.sync.poll();
    expect(b.sync.status).toBe("synced");
    expect(await b.names()).toEqual(["Kitchen"]);
  });

  it("pushes edits an offline pass couldn't, on the next pull", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen");
    await a.sync.sync();
    await a.sync.poll();
    a.net.offline = true;
    await a.save("Kitchen", id, "offline edit");
    await a.sync.sync();
    a.net.offline = false;
    await a.sync.poll();
    const b = await w.machine();
    expect(await b.read(await b.idOf("Kitchen"))).toMatchObject({ note: "offline edit" });
  });
});

describe("the design open in the Editor (#323)", () => {
  async function twoMachines() {
    const w = world();
    const a = await w.machine();
    const aid = await a.save("Kitchen");
    await a.sync.sync();
    let follow: ReturnType<typeof followPulls> | undefined;
    const b = await w.machine({ beforePass: () => follow?.beforePass() ?? Promise.resolve() });
    const bid = await b.idOf("Kitchen");
    const editor = openIn(b, bid);
    editor.shown = await b.read(bid);
    follow = followPulls(editor);
    b.sync.on(follow.event);
    return { a, aid, b, bid, editor, follow };
  }

  it("reloads when a pull replaces it, so its next save can't overwrite the pulled version", async () => {
    const { a, aid, b, editor, follow } = await twoMachines();
    await a.save("Kitchen", aid, "deeper");
    await a.sync.sync();
    await b.sync.sync();
    await follow.idle();

    expect(editor.shown).toMatchObject({ note: "deeper" });
    await editor.flush();
    await b.sync.sync();
    await a.sync.sync();
    expect(await a.read(aid)).toMatchObject({ note: "deeper" });
  });

  it("keeps both copies when it has unsaved edits as a pull comes in", async () => {
    const { a, aid, b, bid, editor, follow } = await twoMachines();
    await a.save("Kitchen", aid, "from a");
    await a.sync.sync();
    editor.edit("unsaved in b");
    await b.sync.sync();
    await follow.idle();

    expect(editor.reloads).toBe(0);
    expect(editor.shown).toMatchObject({ note: "unsaved in b" });
    expect(await b.read(bid)).toMatchObject({ note: "unsaved in b" });
    expect(await b.read(await b.idOf("Kitchen (conflict)"))).toMatchObject({ note: "from a" });
  });

  it("leaves it alone when a pull replaces another design", async () => {
    const { a, b, editor } = await twoMachines();
    const other = await a.save("Desk");
    await a.sync.sync();
    await b.sync.sync();
    await a.save("Desk", other, "wider");
    await a.sync.sync();
    await b.sync.sync();
    expect(editor.reloads).toBe(0);
  });
});

describe("tombstones purged after 30 days (#383)", () => {
  /**
   * Machine b synced Kitchen and Desk, then didn't sync while a deleted Kitchen and the purge ran.
   */
  async function away() {
    const w = world();
    const a = await w.machine();
    const kitchen = await a.save("Kitchen");
    await a.save("Desk");
    await a.sync.sync();
    const b = await w.machine({ orca: true });
    await a.remove(kitchen);
    await a.sync.sync();
    w.h.clock.now += 31 * DAY;
    await purgeTombstones(w.h.db, w.h.clock.now);
    return { w, a, b };
  }

  it("deletes a design deleted elsewhere on a machine that was away, instead of uploading it again", async () => {
    const { a, b } = await away();
    await b.sync.sync();
    expect(await b.names()).toEqual(["Desk"]);
    await a.sync.sync();
    expect(await a.names()).toEqual(["Desk"]);
  });

  it("keeps it, uploaded as a design of its own, when it was edited on the machine that was away", async () => {
    const { a, b } = await away();
    await b.save("Kitchen", await b.idOf("Kitchen"), "edited while away");
    await b.sync.sync();
    expect(await b.names()).toEqual(["Desk", "Kitchen"]);
    await a.sync.sync();
    expect(await a.names()).toEqual(["Desk", "Kitchen"]);
  });

  it("clears them from a machine whose session ended while it was away", async () => {
    const w = world();
    const a = await w.machine();
    const kitchen = await a.save("Kitchen");
    await a.save("Desk");
    await a.sync.sync();
    const b = await w.machine({ orca: true });
    await a.remove(kitchen);
    await a.sync.sync();
    w.h.clock.now += 91 * DAY;
    await purgeTombstones(w.h.db, w.h.clock.now);
    expect(await b.open()).toBe(false);
    await b.signIn();
    expect(await b.names()).toEqual(["Desk"]);
  });

  it("uploads again a design the server lost when the machine synced within the window", async () => {
    const w = world();
    const a = await w.machine();
    await a.save("Kitchen");
    await a.sync.sync();
    w.h.db.sqlite.exec("DELETE FROM designs");
    await a.sync.sync();
    expect(await a.names()).toEqual(["Kitchen"]);
    const b = await w.machine();
    expect(await b.names()).toEqual(["Kitchen"]);
  });
});

describe("projects in sync (#399)", () => {
  it("moves a design into a project, and another machine sees it there", async () => {
    const w = world();
    const a = await w.machine();
    const id = await a.save("Kitchen cutlery");
    await a.sync.sync();
    const kitchen = await a.sync.createProject("Kitchen");
    expect(a.sync.projects()).toEqual([kitchen]);
    await a.sync.moveToProject(id, kitchen.id);
    expect(a.sync.projectOf(id)).toBe(kitchen.id);
    expect(a.events).toContainEqual({ type: "projects" });

    const b = await w.machine({ orca: true });
    expect(b.sync.projects()).toEqual([kitchen]);
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBe(kitchen.id);
    expect(b.sent.filter((t) => t === "writeDesign")).toHaveLength(1);

    await b.sync.moveToProject(await b.idOf("Kitchen cutlery"), null);
    await a.sync.poll();
    expect(a.sync.projectOf(id)).toBeNull();
    expect(await a.names()).toEqual(["Kitchen cutlery"]);
  });

  it("files a new design in its project with its first upload", async () => {
    const w = world();
    const a = await w.machine();
    const garage = await a.sync.createProject("Garage");
    const id = await a.save("Shelf bins");
    await a.sync.moveToProject(id, garage.id);
    expect(a.sync.projectOf(id)).toBe(garage.id);
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Shelf bins"))).toBe(garage.id);
    expect(a.requests.filter((r) => r.includes("/project "))).toEqual([]);
  });

  it("renames a project on every machine", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const b = await w.machine();
    await a.sync.renameProject(p.id, "Pantry");
    expect(a.sync.projects()).toEqual([{ id: p.id, name: "Pantry" }]);
    await b.sync.poll();
    expect(b.sync.projects()).toEqual([{ id: p.id, name: "Pantry" }]);
  });

  it("deletes a project's designs on every machine, edits not yet pushed here too", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Garage");
    const bins = await a.save("Shelf bins");
    const pegs = await a.save("Wall pegs");
    await a.save("Desk");
    await a.sync.moveToProject(bins, p.id);
    await a.sync.moveToProject(pegs, p.id);
    const b = await w.machine();
    expect(await b.names()).toEqual(["Desk", "Shelf bins", "Wall pegs"]);

    await a.save("Shelf bins", bins, "taller"); // not pushed yet
    await a.sync.deleteProject(p.id);
    expect(await a.names()).toEqual(["Desk"]);
    expect(a.sync.projects()).toEqual([]);
    await b.sync.poll();
    expect(await b.names()).toEqual(["Desk"]);
    expect(b.sync.projects()).toEqual([]);
  });

  it("keeps syncing a design moved out of a project elsewhere before the project was deleted here (#447)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Garage");
    const bins = await a.save("Shelf bins");
    await a.sync.moveToProject(bins, p.id);
    const b = await w.machine();
    const bid = await b.idOf("Shelf bins");
    await b.sync.moveToProject(bid, null); // a hasn't pulled this yet

    await a.save("Shelf bins", bins, "taller");
    await a.sync.deleteProject(p.id);
    expect(await a.names()).toEqual(["Shelf bins"]);
    expect(a.sync.projectOf(bins)).toBeNull();
    await b.sync.poll();
    expect(await b.read(bid)).toMatchObject({ note: "taller" });

    await b.save("Shelf bins", bid, "from b");
    await b.sync.sync();
    await a.sync.sync();
    expect(await a.read(bins)).toMatchObject({ note: "from b" });
  });

  it("deletes a project's designs when a pass read the index before the delete (#483)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Garage");
    const bins = await a.save("Shelf bins");
    await a.save("Desk");
    await a.sync.moveToProject(bins, p.id);
    const b = await w.machine();
    await a.save("Shelf bins", bins, "taller"); // not pushed yet

    // The delete waits to reach the server while a pass reads the index, which still has the project.
    const del = a.hold(`/api/projects/${p.id}`);
    const deleting = a.sync.deleteProject(p.id);
    await del.reached;
    const read = a.hold("/api/designs", { replied: true });
    const inFlight = a.sync.sync();
    await read.reached;
    del.release();
    const marked = (async () => {
      while (a.sync.projects().length) await new Promise((r) => setTimeout(r, 0));
    })();
    await Promise.race([marked, deleting]); // answered, and the links are marked
    read.release();
    await inFlight;
    await deleting;
    expect(await a.names()).toEqual(["Desk"]);

    await a.sync.sync();
    await b.sync.poll();
    await a.sync.sync();
    expect(await a.names()).toEqual(["Desk"]);
    expect(await b.names()).toEqual(["Desk"]);
    expect(await (await w.machine()).names()).toEqual(["Desk"]);
  });

  it("keeps a design moved out of a project that's deleted before the move is sent (#484)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Garage");
    const bins = await a.save("Shelf bins");
    await a.save("Wall pegs");
    await a.sync.moveToProject(bins, p.id);
    await a.sync.moveToProject(await a.idOf("Wall pegs"), p.id);
    const b = await w.machine();

    const moved = a.sync.moveToProject(bins, null); // its pass hasn't run yet
    await a.sync.deleteProject(p.id);
    await moved;
    expect(await a.names()).toEqual(["Shelf bins"]);
    expect(a.sync.projectOf(bins)).toBeNull();
    await b.sync.poll();
    expect(await b.names()).toEqual(["Shelf bins"]);
    expect(b.sync.projectOf(await b.idOf("Shelf bins"))).toBeNull();
    const c = await w.machine();
    expect(await c.names()).toEqual(["Shelf bins"]);
  });

  it("doesn't delete a project while a move out of it can't be sent (#484)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Garage");
    const bins = await a.save("Shelf bins");
    await a.sync.moveToProject(bins, p.id);

    a.net.fail = { path: "/project", status: 503 };
    await a.sync.moveToProject(bins, null);
    a.net.fail = { path: "/project", status: 503 };
    await expect(a.sync.deleteProject(p.id)).rejects.toThrow();
    expect(a.sync.projects()).toEqual([p]);
    await a.sync.deleteProject(p.id);
    expect(await a.names()).toEqual(["Shelf bins"]);
    const b = await w.machine();
    expect(await b.names()).toEqual(["Shelf bins"]);
  });

  it("retries a move the server failed (#477)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const id = await a.save("Kitchen cutlery");
    await a.sync.sync();
    a.net.fail = { path: "/project", status: 503 };
    await a.sync.moveToProject(id, p.id);
    expect(a.sync.status).toBe("offline");
    expect(a.sync.projectOf(id)).toBe(p.id);
    await a.sync.sync();
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBe(p.id);
  });

  it("retries a move the server refused for now (#477)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const id = await a.save("Kitchen cutlery");
    await a.sync.sync();
    a.net.fail = { path: "/project", status: 429 };
    await a.sync.moveToProject(id, p.id);
    expect(a.sync.projectOf(id)).toBe(p.id);
    await a.sync.sync();
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBe(p.id);
  });

  it("sends a move made offline after signing out and back in (#477)", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const id = await a.save("Kitchen cutlery");
    await a.sync.sync();
    a.net.offline = true;
    await a.sync.moveToProject(id, p.id);
    await a.sync.signOut();
    expect(await a.names()).toEqual(["Kitchen cutlery"]);

    a.net.offline = false;
    await a.signIn();
    expect(a.sync.projectOf(await a.idOf("Kitchen cutlery"))).toBe(p.id);
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBe(p.id);
  });

  it("takes a design out of its project when its sync goes off", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const id = await a.save("Kitchen cutlery");
    await a.sync.moveToProject(id, p.id);
    await a.sync.setSyncOn(id, false);
    expect(a.sync.projectOf(id)).toBeNull();
    await a.sync.setSyncOn(id, true);
    expect(a.sync.projectOf(id)).toBeNull();
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBeNull();
  });

  it("syncs a design whose sync was off when it moves into a project", async () => {
    const w = world();
    const a = await w.machine();
    const p = await a.sync.createProject("Kitchen");
    const id = await a.save("Kitchen cutlery");
    await a.sync.setSyncOn(id, false);
    expect(a.sync.isNotSynced(id)).toBe(true);
    await a.sync.moveToProject(id, p.id);
    expect(a.sync.isSyncOff(id)).toBe(false);
    expect(a.sync.isNotSynced(id)).toBe(false);
    const b = await w.machine();
    expect(b.sync.projectOf(await b.idOf("Kitchen cutlery"))).toBe(p.id);
  });

  it("has no projects signed out, and fails to make one offline", async () => {
    const w = world();
    const a = await w.machine();
    await a.sync.createProject("Kitchen");
    a.net.offline = true;
    await expect(a.sync.createProject("Garage")).rejects.toThrow("offline");
    a.net.offline = false;
    await a.sync.signOut();
    expect(a.sync.projects()).toEqual([]);
  });
});
