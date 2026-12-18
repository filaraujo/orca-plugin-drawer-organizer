import { describe, expect, it } from "vitest";
import { purgeTombstones } from "../../src/worker/designs.js";
import { type Browser, DAY, harness, person } from "./harness.js";

const design = (name: string, extra = "") => JSON.stringify({ name, extra }, null, 2) + "\n";

async function signedIn(email = "ada@x.test") {
  const h = harness();
  const b = h.browser();
  await h.signIn(b, person("google", email));
  return { h, b };
}

const put = (b: Browser, id: string, text: string, baseRev = 0, modified = 1) =>
  b.fetch(`/api/designs/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, baseRev, modified }),
  });

const index = async (b: Browser) =>
  ((await (await b.fetch("/api/designs")).json()) as { designs: { id: string; name: string; rev: number; modified: number; deleted: boolean }[] })
    .designs;

describe("the design store on the Worker", () => {
  it("needs a session", async () => {
    const h = harness();
    const b = h.browser();
    expect((await b.fetch("/api/designs")).status).toBe(401);
    expect((await put(b, "a", design("A"))).status).toBe(401);
  });

  it("stores a design and lists it in the index without its text", async () => {
    const { b } = await signedIn();
    const res = await put(b, "a", design("Kitchen"), 0, 1234);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rev: 1 });
    expect(await index(b)).toEqual([{ id: "a", name: "Kitchen", rev: 1, modified: 1234, deleted: false }]);
    const one = await b.fetch("/api/designs/a");
    expect(await one.json()).toEqual({ id: "a", name: "Kitchen", rev: 1, modified: 1234, text: design("Kitchen") });
  });

  it("keeps each account's designs to itself", async () => {
    const { h, b } = await signedIn("ada@x.test");
    await put(b, "a", design("Mine"));
    const other = h.browser();
    await h.signIn(other, person("github", "bob@x.test"));
    expect(await index(other)).toEqual([]);
    expect((await other.fetch("/api/designs/a")).status).toBe(404);
  });

  it("refuses an edit that isn't based on the latest revision", async () => {
    const { b } = await signedIn();
    await put(b, "a", design("A"));
    expect((await put(b, "a", design("A2"), 1)).status).toBe(200);
    const stale = await put(b, "a", design("A3"), 1);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ rev: 2 });
  });

  it("holds 20 designs per account", async () => {
    const { b } = await signedIn();
    for (let i = 0; i < 20; i++) expect((await put(b, `d${i}`, design(`D${i}`))).status).toBe(200);
    const full = await put(b, "d20", design("D20"));
    expect(full.status).toBe(403);
    expect(await full.json()).toMatchObject({ error: "limit" });
    expect((await put(b, "d0", design("D0 edited"), 1)).status).toBe(200);

    await b.fetch("/api/designs/d0", { method: "DELETE" });
    expect((await put(b, "d20", design("D20"))).status).toBe(200);
  });

  it("refuses a design over 256 KB or one that isn't a JSON object", async () => {
    const { b } = await signedIn();
    const big = design("Big", "x".repeat(256 * 1024));
    expect((await put(b, "a", big)).status).toBe(413);
    expect((await put(b, "a", "[1]")).status).toBe(400);
    expect((await put(b, "a", design("Fits", "x".repeat(255 * 1024)))).status).toBe(200);
  });

  it("deletes as a tombstone that can't be written again", async () => {
    const { b } = await signedIn();
    await put(b, "a", design("A"));
    expect((await b.fetch("/api/designs/a", { method: "DELETE" })).status).toBe(204);
    expect(await index(b)).toEqual([{ id: "a", name: "A", rev: 2, modified: 1, deleted: true }]);
    expect((await b.fetch("/api/designs/a")).status).toBe(410);
    expect((await put(b, "a", design("A again"), 2)).status).toBe(410);
  });

  it("purges tombstones older than 30 days, every account's, and leaves designs alone (#383)", async () => {
    const { h, b } = await signedIn();
    const bob = h.browser();
    await h.signIn(bob, person("github", "bob@x.test"));
    await put(b, "old", design("Old"));
    await put(b, "kept", design("Kept"));
    await put(bob, "bobs", design("Bob's"));
    await b.fetch("/api/designs/old", { method: "DELETE" });
    await bob.fetch("/api/designs/bobs", { method: "DELETE" });
    h.clock.now += 5 * DAY;
    await put(b, "recent", design("Recent"));
    await b.fetch("/api/designs/recent", { method: "DELETE" });

    h.clock.now += 26 * DAY;
    await purgeTombstones(h.db, h.clock.now);
    expect((await index(b)).map((d) => d.id).sort()).toEqual(["kept", "recent"]);
    expect(await index(bob)).toEqual([]);
    expect((await b.fetch("/api/designs/old")).status).toBe(404);
  });

  it("tells machines where the purge window starts, and changes the ETag when it purges", async () => {
    const { h, b } = await signedIn();
    await put(b, "a", design("A"));
    await b.fetch("/api/designs/a", { method: "DELETE" });
    const before = await b.fetch("/api/designs");
    expect(await before.json()).toMatchObject({ time: h.clock.now, purgedBefore: h.clock.now - 30 * DAY });
    const etag = before.headers.get("ETag")!;

    h.clock.now += 31 * DAY;
    await purgeTombstones(h.db, h.clock.now);
    const after = await b.fetch("/api/designs", { headers: { "If-None-Match": etag } });
    expect(after.status).toBe(200);
    expect(after.headers.get("ETag")).not.toBe(etag);
  });

  it("refuses writes from another site", async () => {
    const { b } = await signedIn();
    const res = await b.fetch("/api/designs/a", {
      method: "PUT",
      headers: { Origin: "https://evil.test" },
      body: JSON.stringify({ text: design("A"), baseRev: 0, modified: 1 }),
    });
    expect(res.status).toBe(403);
  });
});
