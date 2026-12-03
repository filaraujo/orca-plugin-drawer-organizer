import { describe, expect, it } from "vitest";
import { createWebHost, DOWNLOADS, KEYS } from "../src/web/host.js";

function setup(picked: string | null = null) {
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  const downloads: { name: string; bytes: Uint8Array }[] = [];
  let t = 1000;
  const host = createWebHost({ store, download: (name, bytes) => downloads.push({ name, bytes }), pickFile: async () => picked, now: () => t++ });
  return { host, data, downloads };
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

  it("keeps settings", async () => {
    const { host } = setup();
    expect(await host.handle({ type: "getDefaults" })).toEqual({});
    await host.handle({ type: "setDefaults", defaults: { wall: 2 } });
    expect(await host.handle({ type: "getDefaults" })).toEqual({ wall: 2 });
  });

  it("exports as downloads and has no folders to pick", async () => {
    const { host, downloads } = setup();
    expect(await host.handle({ type: "exportFolder", designId: null })).toEqual({ folder: DOWNLOADS });
    expect(await host.handle({ type: "pickFolder", start: DOWNLOADS })).toEqual({ cancelled: true });
    const res = await host.handle({ type: "exportTo", folder: DOWNLOADS, overwrite: [], files: [{ name: "a_r1c1.stl", base64: btoa("solid") }] });
    expect(res).toEqual({ folder: DOWNLOADS, written: ["a_r1c1.stl"] });
    expect(downloads.map((d) => [d.name, new TextDecoder().decode(d.bytes)])).toEqual([["a_r1c1.stl", "solid"]]);
    await expect(host.handle({ type: "exportTo", files: [{ name: "../x.stl", base64: "" }] })).rejects.toThrow("Unsafe");
  });

  it("opens a design file, or reports a cancel", async () => {
    expect(await setup(design("F")).host.handle({ type: "openDesignFile" })).toEqual({ cancelled: false, path: "", text: design("F") });
    expect(await setup(null).host.handle({ type: "openDesignFile" })).toEqual({ cancelled: true });
  });

  it("answers every request the Python host does", async () => {
    const py = await import("node:fs").then((fs) => fs.readFileSync(new URL("../host/drawer_insert.py", import.meta.url), "utf8"));
    const kinds = [...py.matchAll(/kind == "(\w+)"/g)].map((m) => m[1]);
    expect(kinds.length).toBeGreaterThan(5);
    const { host } = setup();
    for (const type of kinds) {
      await host.handle({ type, designId: "x", files: [] }).catch((e: Error) => expect(e.message).not.toMatch(/Unknown request/));
    }
    await expect(host.handle({ type: "nope" })).rejects.toThrow("Unknown request");
  });
});
