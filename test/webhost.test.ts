import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { checkDesignText, createWebHost, DOWNLOADS, KEYS, MAX_DESIGN_BYTES, STORAGE_FULL, type WebHostIo } from "../src/web/host.js";
import { safeFileName } from "../src/app/exportfiles.js";
import { BRIDGE_TIMEOUT_MS, BRIDGE_VERSION, createPluginBridge, hasOrca, PLUGIN_NO_ANSWER, PLUGIN_REQUESTS } from "../src/web/orca.js";

const python = readFileSync(new URL("../host/drawer_insert.py", import.meta.url), "utf8");
const pythonKinds = [...python.matchAll(/kind == "(\w+)"/g)].map((m) => m[1]);
const designText: { name: string; text?: unknown; size?: "limit" | "limit+1"; fill?: string; ok: boolean }[] = JSON.parse(
  readFileSync(new URL("./host/design-text.json", import.meta.url), "utf8"),
).vectors;

function sized(target: number, fill: string): string {
  const room = target - '{"n":""}'.length;
  const width = new TextEncoder().encode(fill).length;
  return `{"n":"${fill.repeat(Math.floor(room / width))}${"x".repeat(room % width)}"}`;
}

function setup(picked: string | null = null, quota = Infinity, plugin?: WebHostIo["plugin"]) {
  const data = new Map<string, string>();
  const used = () => [...data.values()].reduce((n, v) => n + v.length, 0);
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (used() - (data.get(k)?.length ?? 0) + v.length > quota) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => void data.delete(k),
  };
  const downloads: { name: string; bytes: Uint8Array }[] = [];
  const opened: string[] = [];
  let t = 1000;
  const host = createWebHost({ store, download: (name, bytes) => downloads.push({ name, bytes }), pickFile: async () => picked, now: () => t++, plugin, openUrl: (url) => void opened.push(url) });
  return { host, data, downloads, opened };
}

const design = (name: string) => JSON.stringify({ schemaVersion: 1, name });

describe("web host", () => {
  it("saves, lists newest first, reads, renames and deletes designs", async () => {
    const { host, data } = setup();
    const a = (await host.handle({ type: "writeDesign", designId: null, text: design("A") })) as { id: string };
    const b = (await host.handle({ type: "writeDesign", designId: null, text: design("B") })) as { id: string };
    expect(a.id).not.toBe(b.id);
    expect(((await host.handle({ type: "listDesigns" })) as { name: string }[]).map((d) => d.name)).toEqual(["B", "A"]);

    await host.handle({ type: "writeDesign", designId: a.id, text: design("A2") });
    const list = (await host.handle({ type: "listDesigns" })) as { id: string; name: string }[];
    expect(list.map((d) => d.name)).toEqual(["A2", "B"]);
    expect(await host.handle({ type: "readDesign", designId: a.id })).toEqual({ id: a.id, text: design("A2") });

    await host.handle({ type: "deleteDesign", designId: a.id });
    expect(((await host.handle({ type: "listDesigns" })) as unknown[]).length).toBe(1);
    expect(data.has(KEYS.design(a.id))).toBe(false);
    await expect(host.handle({ type: "readDesign", designId: a.id })).rejects.toThrow("No such design");
  });

  it.each(designText)("checks design text the way the plugin host does: $name", (v) => {
    const text = "text" in v ? v.text : sized(MAX_DESIGN_BYTES + (v.size === "limit+1" ? 1 : 0), v.fill!);
    if (v.ok) expect(checkDesignText(text)).toBe(text);
    else expect(() => checkDesignText(text)).toThrow(/^Design must be/);
  });

  it("saves no design that fails the design-text check", async () => {
    const { host, data } = setup();
    for (const text of ["not json", "[1,2]", undefined, sized(MAX_DESIGN_BYTES + 1, "x")]) {
      await expect(host.handle({ type: "writeDesign", designId: null, text })).rejects.toThrow(/Design must be/);
    }
    expect(data.size).toBe(0);
  });

  it("says so in words when browser storage is full, and keeps no half-saved design", async () => {
    const { host, data } = setup(null, 200);
    const { id } = (await host.handle({ type: "writeDesign", designId: null, text: design("A") })) as { id: string };
    const big = design("B".repeat(150));
    await expect(host.handle({ type: "writeDesign", designId: null, text: big })).rejects.toThrow(STORAGE_FULL);
    await expect(host.handle({ type: "writeDesign", designId: id, text: big })).rejects.toThrow(STORAGE_FULL);
    await expect(host.handle({ type: "setDefaults", defaults: { note: "x".repeat(300) } })).rejects.toThrow(STORAGE_FULL);
    expect(((await host.handle({ type: "listDesigns" })) as { name: string }[]).map((d) => d.name)).toEqual(["A"]);
    expect(await host.handle({ type: "readDesign", designId: id })).toEqual({ id, text: design("A") });
    expect([...data.keys()].filter((k) => k.startsWith("drawer-organizer/design/"))).toEqual([KEYS.design(id)]);
  });

  it("keeps settings", async () => {
    const { host } = setup();
    expect(await host.handle({ type: "getDefaults" })).toEqual({});
    await host.handle({ type: "setDefaults", defaults: { wall: 2 } });
    expect(await host.handle({ type: "getDefaults" })).toEqual({ wall: 2 });
  });

  it("exports one zip download named after the design", async () => {
    const { host, downloads } = setup();
    const files = [
      { name: "a_r1c1.stl", data: new TextEncoder().encode("solid") },
      { name: "a.json", data: new TextEncoder().encode("{}") },
    ];
    const res = await host.handle({ type: "export", name: "a", files });
    expect(res).toEqual({ folder: DOWNLOADS, zip: "a.zip", written: ["a_r1c1.stl", "a.json"] });
    expect(downloads.map((d) => d.name)).toEqual(["a.zip"]);
    expect(new TextDecoder().decode(downloads[0].bytes.subarray(0, 4))).toBe("PK\x03\x04");
    await expect(host.handle({ type: "export", name: "a", files: [{ name: "../x.stl", data: new Uint8Array() }] })).rejects.toThrow("Unsafe");
    await expect(host.handle({ type: "export", name: "../a", files: [] })).rejects.toThrow("Unsafe");
  });

  it("exports a design whose name has non-ASCII letters and digits", async () => {
    const { host, downloads } = setup();
    for (const name of ["Gewürze", "Café ½ drawer", "収納 ٣"]) {
      const base = safeFileName(name);
      const files = [{ name: `${base}_r1c1.stl`, data: new Uint8Array([1]) }];
      expect(await host.handle({ type: "export", name: base, files })).toEqual({ folder: DOWNLOADS, zip: `${base}.zip`, written: files.map((f) => f.name) });
    }
    expect(downloads.map((d) => d.name)).toEqual(["Gewürze.zip", "Café ½ drawer.zip", "収納 ٣.zip"]);
    await expect(host.handle({ type: "export", name: "a", files: [{ name: "ü/x.stl", data: new Uint8Array() }] })).rejects.toThrow("Unsafe");
    await expect(host.handle({ type: "export", name: "a\u0301", files: [] })).rejects.toThrow("Unsafe");
  });

  it("opens a link in a new window", async () => {
    const { host, opened } = setup();
    expect(await host.handle({ type: "openUrl", url: "https://app.example/auth/google/start" })).toBeNull();
    expect(opened).toEqual(["https://app.example/auth/google/start"]);
  });

  it("opens a design file, or reports a cancel", async () => {
    expect(await setup(design("F")).host.handle({ type: "openDesignFile" })).toEqual({ cancelled: false, path: "", text: design("F") });
    expect(await setup(null).host.handle({ type: "openDesignFile" })).toEqual({ cancelled: true });
  });

  it("answers every request the Python shim does", async () => {
    expect(pythonKinds.length).toBeGreaterThan(5);
    const { host } = setup();
    for (const type of pythonKinds) {
      await host.handle({ type, designId: "x", files: [] }).catch((e: Error) => expect(e.message).not.toMatch(/Unknown request/));
    }
    await expect(host.handle({ type: "nope" })).rejects.toThrow("Unknown request");
  });

  it("sends exactly the requests the Python shim answers to it", () => {
    expect([...PLUGIN_REQUESTS].sort()).toEqual([...pythonKinds].sort());
  });
});

function fakeOrca(bridgeVersion: unknown = BRIDGE_VERSION) {
  const seen: Record<string, any>[] = [];
  const designs = new Map<string, string>([["old", JSON.stringify({ name: "From 0.3" })]]);
  let reply: (m: unknown) => void = () => {};
  const orca = {
    onMessage: (cb: (m: unknown) => void) => void (reply = cb),
    postMessage(m: any) {
      seen.push(m);
      const answer = (result: unknown) => reply({ type: "reply", id: m.id, ok: true, result });
      if (m.type === "hello") return queueMicrotask(() => reply(JSON.stringify({ type: "reply", id: m.id, ok: true, result: { bridgeVersion } })));
      if (m.type === "listDesigns") return queueMicrotask(() => answer([...designs.keys()].map((id) => ({ id, name: JSON.parse(designs.get(id)!).name, modified: 1 }))));
      if (m.type === "readDesign") return queueMicrotask(() => (designs.has(m.designId) ? answer({ id: m.designId, text: designs.get(m.designId) }) : reply({ type: "reply", id: m.id, ok: false, error: "FileNotFoundError" })));
      if (m.type === "writeDesign") return queueMicrotask(() => (designs.set(m.designId ?? "new", m.text), answer({ id: m.designId ?? "new" })));
      queueMicrotask(() => answer(null));
    },
  };
  return { orca, seen, designs };
}

describe("inside OrcaSlicer (the Python shim)", () => {
  it("finds window.orca only when OrcaSlicer put it there", () => {
    expect(hasOrca({})).toBe(false);
    expect(hasOrca({ orca: { postMessage() {} } })).toBe(false);
    expect(hasOrca({ orca: fakeOrca().orca })).toBe(true);
  });

  it("keeps designs and settings in the plugin's storage, not the browser's", async () => {
    const { orca, seen, designs } = fakeOrca();
    const { host, data } = setup(null, Infinity, createPluginBridge(orca));
    expect(await host.handle({ type: "hello" })).toEqual({ storage: "plugin" });
    expect(await host.handle({ type: "listDesigns" })).toEqual([{ id: "old", name: "From 0.3", modified: 1 }]);
    expect(await host.handle({ type: "readDesign", designId: "old" })).toEqual({ id: "old", text: designs.get("old") });
    await expect(host.handle({ type: "readDesign", designId: "gone" })).rejects.toThrow("FileNotFoundError");
    await host.handle({ type: "writeDesign", designId: null, text: design("New") });
    await host.handle({ type: "setDefaults", defaults: { wall: 2 } });
    expect(designs.get("new")).toBe(design("New"));
    expect(data.size).toBe(0);
    expect(seen.map((m) => m.type)).toEqual(["hello", "listDesigns", "readDesign", "readDesign", "writeDesign", "setDefaults"]);
    expect(new Set(seen.map((m) => m.id)).size).toBe(seen.length);
  });

  it("exports and opens files in the page, not through Python", async () => {
    const { orca, seen } = fakeOrca();
    const { host, downloads } = setup(design("F"), Infinity, createPluginBridge(orca));
    await host.handle({ type: "export", name: "a", files: [{ name: "a.stl", data: new Uint8Array([1]) }] });
    expect(await host.handle({ type: "openDesignFile" })).toEqual({ cancelled: false, path: "", text: design("F") });
    expect(downloads.map((d) => d.name)).toEqual(["a.zip"]);
    expect(seen).toEqual([]);
  });

  it("says to update the plugin when its bridge doesn't match, and then stores nothing through it", async () => {
    for (const old of [null, BRIDGE_VERSION - 1, BRIDGE_VERSION + 1]) {
      const { orca, seen } = fakeOrca(old);
      const { host } = setup(null, Infinity, createPluginBridge(orca));
      await expect(host.handle({ type: "hello" })).rejects.toThrow(/Update the plugin from OrcaSlicer's plugin hub/);
      await expect(host.handle({ type: "writeDesign", designId: null, text: design("X") })).rejects.toThrow(/Update the plugin/);
      expect(seen.map((m) => m.type)).toEqual(["hello"]);
    }
  });

  it("opens sign-in links through Python, which hands them to the system browser", async () => {
    const { orca, seen } = fakeOrca();
    const { host, opened } = setup(null, Infinity, createPluginBridge(orca));
    await host.handle({ type: "hello" });
    await host.handle({ type: "openUrl", url: "https://app.example/auth/google/start" });
    expect(seen.map((m) => [m.type, m.url])).toEqual([["hello", undefined], ["openUrl", "https://app.example/auth/google/start"]]);
    expect(opened).toEqual([]);
  });

  it("opens links in the page when the plugin predates openUrl", async () => {
    const old = async (m: Record<string, any>) => {
      if (m.type === "hello") return { bridgeVersion: BRIDGE_VERSION };
      throw new Error("ValueError: Unknown request: openUrl");
    };
    const { host, opened } = setup(null, Infinity, old);
    await host.handle({ type: "hello" });
    await host.handle({ type: "openUrl", url: "https://app.example/auth/github/start" });
    expect(opened).toEqual(["https://app.example/auth/github/start"]);
  });

  it("fails a request Python never answers after the timeout, with a message that says what to do", async () => {
    vi.useFakeTimers();
    try {
      const replies: ((m: unknown) => void)[] = [];
      const sent: any[] = [];
      const bridge = createPluginBridge({ postMessage: (m) => sent.push(m), onMessage: (cb) => replies.push(cb) });
      const lost = bridge({ type: "hello" });
      const answered = bridge({ type: "listDesigns" });
      replies[0]({ type: "reply", id: sent[1].id, ok: true, result: [] });
      expect(await answered).toEqual([]);
      const failed = expect(lost).rejects.toThrow(PLUGIN_NO_ANSWER);
      await vi.advanceTimersByTimeAsync(BRIDGE_TIMEOUT_MS);
      await failed;
      expect(PLUGIN_NO_ANSWER).toMatch(/Restart OrcaSlicer/);
      replies[0]({ type: "reply", id: sent[0].id, ok: true, result: { bridgeVersion: BRIDGE_VERSION } });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("fails a request at once when postMessage throws", async () => {
    const bridge = createPluginBridge({ postMessage: () => { throw new Error("gone"); }, onMessage: () => {} });
    await expect(bridge({ type: "hello" })).rejects.toThrow("gone");
  });
});
