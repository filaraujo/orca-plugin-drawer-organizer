import { describe, expect, it } from "vitest";
import { DAY, harness, person } from "./harness.js";

const me = async (b: { fetch(p: string): Promise<Response> }) => {
  const res = await b.fetch("/api/me");
  return res.status === 200 ? ((await res.json()) as { account: { id: string; email: string; providers: string[] } }).account : null;
};

describe("sign-in in a browser", () => {
  it("signs in with a provider and returns to the page it came from", async () => {
    const h = harness();
    const b = h.browser();
    expect(await me(b)).toBeNull();

    const res = await h.signIn(b, person("google", "Ada@Example.com"), "/auth/google/start?return=%2Fguide%2Fsettings");
    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/guide/settings");
    expect(await me(b)).toMatchObject({ email: "ada@example.com", name: "Ada", providers: ["google"] });
  });

  it("sends the browser to the provider with a state it checks on return", async () => {
    const h = harness();
    const b = h.browser();
    const started = await b.fetch("/auth/github/start");
    expect(started.status).toBe(302);
    expect(new URL(started.headers.get("Location")!).origin).toBe("https://idp.test");

    const forged = await b.fetch("/auth/github/callback?code=x&state=not-the-state");
    expect(forged.status).toBe(400);
    expect(await me(b)).toBeNull();
  });

  it("returns only to a path on this site", async () => {
    const h = harness();
    for (const to of ["//evil.test/", "https://evil.test/", "/\\evil.test"]) {
      const res = await h.signIn(h.browser(), person("google", "a@x.test"), `/auth/google/start?return=${encodeURIComponent(to)}`);
      expect(res.headers.get("Location")).toBe("/");
    }
  });

  it("keeps the session in an https-only cookie scripts can't read", async () => {
    const h = harness();
    const res = await h.signIn(h.browser(), person("google", "a@x.test"));
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("__Host-session="))!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain(`Max-Age=${90 * 86400}`);
  });

  it("refuses a provider that isn't set up", async () => {
    const h = harness();
    expect((await h.browser().fetch("/auth/facebook/start")).status).toBe(404);
  });

  it("turns away an account with no email", async () => {
    const h = harness();
    const b = h.browser();
    expect((await h.signIn(b, person("github", ""))).status).toBe(400);
    expect(await me(b)).toBeNull();
  });
});

describe("linking accounts by verified email", () => {
  it("joins providers with the same verified email into one account", async () => {
    const h = harness();
    const a = h.browser();
    await h.signIn(a, person("google", "ada@example.com"));
    const b = h.browser();
    await h.signIn(b, person("github", "ADA@example.com"));
    const c = h.browser();
    await h.signIn(c, person("microsoft", "ada@example.com"));

    const first = await me(a);
    expect(await me(b)).toEqual(first);
    expect(await me(c)).toEqual(first);
    expect(first!.providers).toEqual(["github", "google", "microsoft"]);
  });

  it("doesn't link on an unverified email, either way", async () => {
    const h = harness();
    const a = h.browser();
    await h.signIn(a, person("google", "ada@example.com"));
    const b = h.browser();
    await h.signIn(b, person("microsoft", "ada@example.com", { emailVerified: false }));
    expect((await me(b))!.id).not.toBe((await me(a))!.id);

    const h2 = harness();
    const c = h2.browser();
    await h2.signIn(c, person("github", "bob@example.com", { emailVerified: false }));
    const d = h2.browser();
    await h2.signIn(d, person("google", "bob@example.com"));
    expect((await me(d))!.id).not.toBe((await me(c))!.id);
  });

  it("signs the same provider account in to the same user every time", async () => {
    const h = harness();
    const a = h.browser();
    await h.signIn(a, person("google", "ada@example.com"));
    const b = h.browser();
    await h.signIn(b, person("google", "ada@example.com"));
    expect((await me(b))!.id).toBe((await me(a))!.id);
  });
});

describe("profile picture", () => {
  const picture = async (b: { fetch(p: string): Promise<Response> }) =>
    ((await (await b.fetch("/api/me")).json()) as { account: { picture: string | null } }).account.picture;

  it("keeps the picture of the provider last signed in with, for google and github", async () => {
    const h = harness();
    const a = h.browser();
    await h.signIn(a, person("google", "ada@example.com", { picture: "https://lh3.googleusercontent.com/a/ada" }));
    expect(await picture(a)).toBe("https://lh3.googleusercontent.com/a/ada");

    await h.signIn(h.browser(), person("github", "ada@example.com", { picture: "https://avatars.githubusercontent.com/u/1" }));
    expect(await picture(a)).toBe("https://avatars.githubusercontent.com/u/1");

    await h.signIn(h.browser(), person("google", "ada@example.com", { picture: "https://lh3.googleusercontent.com/a/new" }));
    expect(await picture(a)).toBe("https://lh3.googleusercontent.com/a/new");

    await h.signIn(h.browser(), person("google", "ada@example.com", { picture: null }));
    expect(await picture(a)).toBeNull();
  });

  it("stores nothing that isn't an https address", async () => {
    const h = harness();
    for (const bad of ["http://lh3.googleusercontent.com/a", "javascript:alert(1)", "data:image/png;base64,AA", "not a url"]) {
      const b = h.browser();
      await h.signIn(b, person("google", "ada@example.com", { picture: bad }));
      expect(await picture(b)).toBeNull();
    }
  });
});

describe("sessions", () => {
  it("last 90 days and renew on use", async () => {
    const h = harness();
    const b = h.browser();
    await h.signIn(b, person("google", "a@x.test"));

    h.clock.now += 89 * DAY;
    const used = await b.fetch("/api/me");
    expect(used.status).toBe(200);
    expect(used.headers.getSetCookie()[0]).toContain(`Max-Age=${90 * 86400}`);

    h.clock.now += 89 * DAY;
    expect(await me(b)).not.toBeNull();

    h.clock.now += 90 * DAY;
    expect(await me(b)).toBeNull();
  });

  it("renew at most once a day", async () => {
    const h = harness();
    const b = h.browser();
    await h.signIn(b, person("google", "a@x.test"));
    h.clock.now += DAY / 2;
    expect((await b.fetch("/api/me")).headers.getSetCookie()).toEqual([]);
  });

  it("end on sign-out", async () => {
    const h = harness();
    const b = h.browser();
    await h.signIn(b, person("google", "a@x.test"));
    const stolen = b.cookies.get("__Host-session")!;

    expect((await b.fetch("/auth/signout", { method: "POST" })).status).toBe(204);
    expect(await me(b)).toBeNull();
    const replay = h.browser();
    replay.cookies.set("__Host-session", stolen);
    expect(await me(replay)).toBeNull();
  });

  it("don't end on a sign-out from another site", async () => {
    const h = harness();
    const b = h.browser();
    await h.signIn(b, person("google", "a@x.test"));
    const res = await b.fetch("/auth/signout", { method: "POST", headers: { Origin: "https://evil.test" } });
    expect(res.status).toBe(403);
    expect(await me(b)).not.toBeNull();
  });
});

describe("handoff from Orca's tab to the system browser", () => {
  async function begin(h: ReturnType<typeof harness>) {
    const tab = h.browser();
    const res = await tab.fetch("/auth/handoff", { method: "POST" });
    const handoff = (await res.json()) as { id: string; secret: string; code: string };
    const poll = (secret = handoff.secret) =>
      tab.fetch("/auth/handoff/poll", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: handoff.id, secret }),
      });
    return { tab, handoff, poll };
  }

  const confirmIn = (b: ReturnType<ReturnType<typeof harness>["browser"]>, id: string) =>
    b.fetch("/auth/handoff/confirm", { method: "POST", body: new URLSearchParams({ id }) });

  it("signs the tab in once the browser signs in and confirms", async () => {
    const h = harness();
    const { tab, handoff, poll } = await begin(h);
    expect((await poll()).status).toBe(202);

    const system = h.browser();
    const signedIn = await h.signIn(system, person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
    expect(signedIn.status).toBe(200);
    const html = await signedIn.text();
    expect(html).toContain(handoff.code);
    expect(html).toContain("ada@example.com");
    expect((await poll()).status).toBe(202);

    expect((await confirmIn(system, handoff.id)).status).toBe(200);
    const ready = await poll();
    expect(ready.status).toBe(200);
    expect(((await ready.json()) as { account: { email: string } }).account.email).toBe("ada@example.com");
    expect(await me(tab)).toMatchObject({ email: "ada@example.com" });

    expect(await me(system)).toBeNull();
    expect((await poll()).status).toBe(410);
  });

  it("can only be confirmed by the browser that signed in", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    await h.signIn(h.browser(), person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
    expect((await confirmIn(h.browser(), handoff.id)).status).toBe(410);
    expect((await poll()).status).toBe(202);
  });

  it("can't be signed in to twice", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    const start = `/auth/google/start?handoff=${handoff.id}`;
    await h.signIn(h.browser(), person("google", "ada@example.com"), start);
    expect((await h.signIn(h.browser(), person("google", "eve@example.com"), start)).status).toBe(410);
  });

  it("needs the tab's secret to collect the session", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    const system = h.browser();
    await h.signIn(system, person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
    await confirmIn(system, handoff.id);
    expect((await poll("guess")).status).toBe(410);
    expect((await poll()).status).toBe(200);
  });

  it("warns against a link someone else sent, and says when the sign-in started", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    h.clock.now += 75_000;
    const html = await (await h.signIn(h.browser(), person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`)).text();
    expect(html).toContain(
      "Only continue if you started this sign-in in OrcaSlicer on your own computer, just now. If someone sent you this link or code, cancel.",
    );
    expect(html).toContain("started 1 minute ago");
  });

  it.each([
    [10_000, "started less than a minute ago"],
    [4 * 60_000 + 5_000, "started 4 minutes ago"],
  ])("says how long ago the sign-in started (%i ms)", async (wait, words) => {
    const h = harness();
    const { handoff } = await begin(h);
    h.clock.now += wait;
    const html = await (await h.signIn(h.browser(), person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`)).text();
    expect(html).toContain(words);
  });

  it("offers Cancel as prominently as Confirm", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    const html = await (await h.signIn(h.browser(), person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`)).text();
    const buttons = [...html.matchAll(/<button([^>]*)>([^<]*)<\/button>/g)].map((m) => ({ attrs: m[1], text: m[2] }));
    expect(buttons.map((b) => b.text)).toEqual(["Cancel", "Sign in to OrcaSlicer"]);
    const cls = (attrs: string) => /class="([^"]*)"/.exec(attrs)?.[1];
    expect(cls(buttons[0].attrs)).toBe(cls(buttons[1].attrs));
  });

  it("cancelled, the tab is never signed in", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    const system = h.browser();
    await h.signIn(system, person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
    const cancelled = await system.fetch("/auth/handoff/cancel", { method: "POST", body: new URLSearchParams({ id: handoff.id }) });
    expect(cancelled.status).toBe(200);
    expect(await cancelled.text()).toContain("OrcaSlicer won't be signed in");
    expect((await poll()).status).toBe(410);
    expect((await confirmIn(system, handoff.id)).status).toBe(410);
  });

  it("can only be cancelled by the browser that signed in", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    const system = h.browser();
    await h.signIn(system, person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
    const other = await h.browser().fetch("/auth/handoff/cancel", { method: "POST", body: new URLSearchParams({ id: handoff.id }) });
    expect(other.status).toBe(410);
    expect((await confirmIn(system, handoff.id)).status).toBe(200);
    expect((await poll()).status).toBe(200);
  });

  it("expires after 10 minutes", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    h.clock.now += 10 * 60_000;
    expect((await poll()).status).toBe(410);
    expect((await h.browser().fetch(`/auth/google/start?handoff=${handoff.id}`)).status).toBe(410);
  });
});

describe("routes", () => {
  it("serves /privacy: what is stored, where, and that nothing is shared", async () => {
    const h = harness();
    const res = await h.browser().fetch("/privacy");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("text/html");
    const html = await res.text();
    for (const words of ["email address and name", "your profile picture's address", "id each provider uses", "designs", "Cloudflare", "not shared", "short name for the device", "when it was created and last used"]) {
      expect(html).toContain(words);
    }
  });

  it("leaves every other path to the app", async () => {
    const h = harness();
    for (const path of ["/", "/guide/settings", "/authors", "/api/unknown"]) {
      expect(await (await h.browser().fetch(path)).text()).toBe("app");
    }
  });

  it("lists the providers that are set up", async () => {
    const h = harness();
    expect(await (await h.browser().fetch("/auth/providers")).json()).toEqual({ providers: ["google", "github", "microsoft"] });
  });

  it("uses a plain session cookie over http, for a local server", async () => {
    const h = harness();
    const local = h.browser("http://127.0.0.1:8765");
    const res = await h.signIn(local, person("google", "a@x.test"));
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("session="))!;
    expect(cookie).not.toContain("Secure");
    expect(await me(local)).toMatchObject({ email: "a@x.test" });
  });
});
