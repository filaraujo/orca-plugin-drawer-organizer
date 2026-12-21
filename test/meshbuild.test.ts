import { describe, expect, it } from "vitest";
import type { Design } from "../src/core/index.js";
import { workerMeshBuild, type BuildReply, type BuildRequest } from "../src/app/meshbuild.js";

/** A stand-in Worker: it keeps what it's sent, and `reply` answers the build it's on. */
function fakeWorker() {
  const sent: BuildRequest[] = [];
  const w = {
    sent,
    terminated: false,
    onmessage: null as ((e: MessageEvent<BuildReply>) => void) | null,
    onerror: null as ((e: ErrorEvent) => void) | null,
    postMessage: (m: BuildRequest) => void sent.push(m),
    terminate() {
      w.terminated = true;
    },
    reply: (data: BuildReply) => w.onmessage!({ data } as MessageEvent<BuildReply>),
    fail: () => w.onerror!({ preventDefault() {} } as ErrorEvent),
  };
  return w;
}

const design = (name: string) => ({ name }) as unknown as Design;
const builds = (w: ReturnType<typeof fakeWorker>) => w.sent.flatMap((m) => ("design" in m ? [m.design.name] : []));
const stl = (n: number) => new Uint8Array([n]);

describe("workerMeshBuild", () => {
  it("sends the WASM first, then one design at a time", async () => {
    const w = fakeWorker();
    const build = workerMeshBuild(new Uint8Array([1, 2]), () => w as unknown as Worker);
    expect(w.sent[0]).toEqual({ wasm: new Uint8Array([1, 2]) });
    const a = build(design("a"));
    const b = build(design("b"));
    expect(builds(w)).toEqual(["a"]);
    w.reply({ stls: [stl(1)] });
    expect(await a).toEqual([stl(1)]);
    expect(builds(w)).toEqual(["a", "b"]);
    w.reply({ stls: [stl(2)] });
    expect(await b).toEqual([stl(2)]);
  });

  it("drops a waiting design for a newer one: only the last edit is built next", async () => {
    const w = fakeWorker();
    const build = workerMeshBuild(new Uint8Array(), () => w as unknown as Worker);
    const a = build(design("a"));
    const b = build(design("b"));
    const c = build(design("c"));
    expect(await b).toBeNull();
    w.reply({ stls: [stl(1)] });
    expect(await a).toEqual([stl(1)]);
    expect(builds(w)).toEqual(["a", "c"]);
    w.reply({ stls: [stl(3)] });
    expect(await c).toEqual([stl(3)]);
  });

  it("gives up on a Worker that couldn't build: that design and the next build on the page's thread", async () => {
    const w = fakeWorker();
    const build = workerMeshBuild(new Uint8Array(), () => w as unknown as Worker);
    const a = build(design("a"));
    const b = build(design("b"));
    w.reply({ error: "out of memory" });
    expect(w.terminated).toBe(true);
    // No geometry engine in this test, so the page's thread fails too, as generate() does.
    await expect(a).rejects.toThrow("initGeometry");
    await expect(b).rejects.toThrow("initGeometry");
    expect(builds(w)).toEqual(["a"]);
  });

  it("builds on the page's thread when the Worker can't start or breaks", async () => {
    const thrown = workerMeshBuild(new Uint8Array(), () => {
      throw new Error("no workers here");
    });
    // On the page's thread, a design that can't be built fails as generate() does.
    await expect(thrown(design("a"))).rejects.toThrow();

    const w = fakeWorker();
    const build = workerMeshBuild(new Uint8Array(), () => w as unknown as Worker);
    const a = build(design("a"));
    w.fail();
    expect(w.terminated).toBe(true);
    await expect(a).rejects.toThrow();
    expect(builds(w)).toEqual(["a"]);
  });
});
