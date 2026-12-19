import { describe, expect, it } from "vitest";
import { type Browser, harness, person } from "./harness.js";

const design = (name: string) => JSON.stringify({ name }, null, 2) + "\n";

async function signedIn(email = "ada@x.test") {
  const h = harness();
  const b = h.browser();
  await h.signIn(b, person("google", email));
  return { h, b };
}

const send = (b: Browser, path: string, method: string, body?: unknown) =>
  b.fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const put = (b: Browser, id: string, name: string, project?: string) =>
  send(b, `/api/designs/${id}`, "PUT", { text: design(name), baseRev: 0, modified: 1, ...(project === undefined ? {} : { project }) });
const make = (b: Browser, id: string, name: string) => send(b, "/api/projects", "POST", { id, name });
const move = (b: Browser, id: string, project: string | null) => send(b, `/api/designs/${id}/project`, "PUT", { project });

type Index = { designs: { id: string; rev: number; deleted: boolean; project: string | null }[]; projects: { id: string; name: string }[] };
const index = async (b: Browser) => (await (await b.fetch("/api/designs")).json()) as Index;
const projectOf = async (b: Browser, id: string) => (await index(b)).designs.find((d) => d.id === id)!.project;

describe("projects on the Worker (#399)", () => {
  it("makes projects, listed by name with the designs index", async () => {
    const { b } = await signedIn();
    expect(await (await make(b, "p2", " Kitchen ")).json()).toEqual({ id: "p2", name: "Kitchen" });
    await make(b, "p1", "garage");
    expect((await index(b)).projects).toEqual([
      { id: "p1", name: "garage" },
      { id: "p2", name: "Kitchen" },
    ]);
  });

  it("makes no second project when a create is sent again", async () => {
    const { b } = await signedIn();
    await make(b, "p1", "Kitchen");
    expect((await make(b, "p1", "Kitchen")).status).toBe(200);
    expect((await index(b)).projects).toHaveLength(1);
  });

  it("refuses a project with no name, or a name over 80 characters", async () => {
    const { b } = await signedIn();
    expect((await make(b, "p1", "  ")).status).toBe(400);
    expect((await make(b, "p1", "x".repeat(81))).status).toBe(400);
    expect((await make(b, "bad id!", "Kitchen")).status).toBe(400);
  });

  it("renames a project", async () => {
    const { b } = await signedIn();
    await make(b, "p1", "Kitchen");
    expect((await send(b, "/api/projects/p1", "PATCH", { name: "Pantry" })).status).toBe(200);
    expect((await index(b)).projects).toEqual([{ id: "p1", name: "Pantry" }]);
    expect((await send(b, "/api/projects/nope", "PATCH", { name: "X" })).status).toBe(404);
  });

  it("moves a design into a project and out again without a new revision", async () => {
    const { b } = await signedIn();
    await make(b, "p1", "Kitchen");
    await put(b, "a", "Cutlery");
    expect(await projectOf(b, "a")).toBeNull();
    expect((await move(b, "a", "p1")).status).toBe(204);
    expect(await projectOf(b, "a")).toBe("p1");
    expect((await move(b, "a", null)).status).toBe(204);
    const a = (await index(b)).designs[0];
    expect(a).toMatchObject({ project: null, rev: 1 });
  });

  it("refuses a move into a project that isn't the account's, or of a deleted design", async () => {
    const { h, b } = await signedIn();
    const bob = h.browser();
    await h.signIn(bob, person("github", "bob@x.test"));
    await make(bob, "bobs", "Bob's");
    await put(b, "a", "Cutlery");
    expect((await move(b, "a", "bobs")).status).toBe(404);
    expect((await move(b, "missing", null)).status).toBe(404);
    await b.fetch("/api/designs/a", { method: "DELETE" });
    expect((await move(b, "a", null)).status).toBe(410);
  });

  it("files a first upload in the project it names, and nowhere when the project is unknown", async () => {
    const { b } = await signedIn();
    await make(b, "p1", "Kitchen");
    await put(b, "a", "Cutlery", "p1");
    await put(b, "b", "Spices", "gone");
    expect(await projectOf(b, "a")).toBe("p1");
    expect(await projectOf(b, "b")).toBeNull();
  });

  it("deletes a project and its designs as tombstones, and leaves the rest", async () => {
    const { b } = await signedIn();
    await make(b, "p1", "Garage");
    await put(b, "a", "Shelf bins", "p1");
    await put(b, "b", "Wall pegs", "p1");
    await put(b, "c", "Desk");
    expect((await send(b, "/api/projects/p1", "DELETE")).status).toBe(204);
    const { designs, projects } = await index(b);
    expect(projects).toEqual([]);
    expect(designs.map((d) => [d.id, d.deleted, d.project]).sort()).toEqual([
      ["a", true, null],
      ["b", true, null],
      ["c", false, null],
    ]);
  });

  it("changes the index's ETag on a move, a rename and a new project", async () => {
    const { b } = await signedIn();
    await put(b, "a", "Cutlery");
    const etag = async () => (await b.fetch("/api/designs")).headers.get("ETag");
    const seen = new Set([await etag()]);
    await make(b, "p1", "Kitchen");
    seen.add(await etag());
    await move(b, "a", "p1");
    seen.add(await etag());
    await send(b, "/api/projects/p1", "PATCH", { name: "Pantry" });
    seen.add(await etag());
    expect(seen.size).toBe(4);
  });

  it("keeps each account's projects to itself, and needs a session", async () => {
    const { h, b } = await signedIn();
    await make(b, "p1", "Kitchen");
    const bob = h.browser();
    await h.signIn(bob, person("github", "bob@x.test"));
    expect((await index(bob)).projects).toEqual([]);
    expect((await send(bob, "/api/projects/p1", "PATCH", { name: "Mine" })).status).toBe(404);
    await send(bob, "/api/projects/p1", "DELETE");
    expect((await index(b)).projects).toEqual([{ id: "p1", name: "Kitchen" }]);
    expect((await make(h.browser(), "p9", "X")).status).toBe(401);
  });
});
