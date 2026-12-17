import { describe, expect, it } from "vitest";
import { createSync, type SyncEvent } from "../../src/app/sync.js";
import { createWebHost } from "../../src/web/host.js";
import { harness, person } from "./harness.js";

const ada = person("google", "ada@x.test");
const text = (name: string, note = "") => JSON.stringify({ schemaVersion: 1, name, note }, null, 2) + "\n";

/** Stands in for the Python plugin's design storage, so a machine can run as Orca's tab. */
function fakePlugin(now: () => number) {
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

/** One server, and machines that each have their own host storage, browser cookies and sync engine. */
function world() {
  const h = harness();
  let t = 1_000;
  const now = () => (t += 10);

  async function machine({ orca = false, signIn = true } = {}) {
    const data = new Map<string, string>();
    const store = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const host = createWebHost({ store, download() {}, pickFile: async () => null, now, plugin: orca ? fakePlugin(now) : undefined });
    const call = (type: string, payload: Record<string, unknown> = {}) => host.handle({ type, ...payload });
    const browser = h.browser();
    const net = { offline: false };
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (net.offline) throw new TypeError("Failed to fetch");
      return browser.fetch(String(input), init);
    }) as typeof globalThis.fetch;
    const sent: string[] = [];
    const sync = createSync({ host: (type, payload) => (sent.push(type), call(type, payload)), fetch, storage: store, debounceMs: 0 });
    const events: SyncEvent[] = [];
    sync.on((e) => events.push(e));

    const m = {
      sync,
      events,
      net,
      sent,
      call,
      store,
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

  it("uploads the 20 most recently changed designs on first sign-in and keeps the rest local as Not synced", async () => {
    const w = world();
    const a = await w.machine({ signIn: false });
    const ids: string[] = [];
    for (let i = 0; i < 22; i++) ids.push(await a.save(`D${i}`));
    await a.signIn();

    expect(a.sync.isNotSynced(ids[0])).toBe(true);
    expect(a.sync.isNotSynced(ids[1])).toBe(true);
    expect(a.sync.isNotSynced(ids[2])).toBe(false);
    expect([...a.sync.notSynced()].sort()).toEqual([ids[0], ids[1]].sort());
    const b = await w.machine();
    expect((await b.list()).length).toBe(20);
    expect(await b.names()).not.toContain("D0");
  });

  it("keeps a 21st design local, and uploads the most recently changed Not synced design when a slot frees up", async () => {
    const w = world();
    const a = await w.machine();
    const ids: string[] = [];
    for (let i = 0; i < 20; i++) ids.push(await a.save(`D${i}`));
    await a.sync.sync();
    const older = await a.save("Over 1");
    const newer = await a.save("Over 2");
    await a.sync.sync();
    expect(a.sync.isNotSynced(older)).toBe(true);
    expect(a.sync.isNotSynced(newer)).toBe(true);
    expect(a.sync.status).toBe("synced");

    const b = await w.machine();
    await b.remove(await b.idOf("D5"));
    await b.sync.sync();

    await a.sync.sync();
    expect(await a.names()).not.toContain("D5");
    expect(a.sync.isNotSynced(newer)).toBe(false);
    expect(a.sync.isNotSynced(older)).toBe(true);
    await b.sync.sync();
    expect(await b.names()).toContain("Over 2");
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
    for (let i = 0; i < 20; i++) await a.save(`D${i}`);
    await a.sync.sync();
    const over = await a.save("Over");
    const edited = await a.idOf("D3");
    await a.sync.sync();

    a.net.offline = true;
    await a.save("D3", edited, "unpushed");
    await a.sync.signOut();
    expect(await a.names()).toEqual(["D3", "Over"]);
    expect(a.sync.status).toBe("signed-out");
    expect(a.sync.isNotSynced(over)).toBe(true);
    expect(a.sync.isNotSynced(edited)).toBe(true);

    a.net.offline = false;
    await a.signIn();
    expect((await a.list()).length).toBe(21);
    expect(await a.read(await a.idOf("D3"))).toMatchObject({ note: "unpushed" });
    expect(await a.names()).not.toContain("D3 (conflict)");
    expect(a.sync.isNotSynced(over)).toBe(true);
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
