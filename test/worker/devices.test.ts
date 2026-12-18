import { describe, expect, it } from "vitest";
import { deviceLabel } from "../../src/worker/device.js";
import { deleteUserSession, listSessions } from "../../src/worker/store.js";
import { DAY, harness, person, type Browser } from "./harness.js";

const MAC_CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const WIN_EDGE =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
/** Orca's tab on macOS is a WKWebView: no browser name of its own. */
const MAC_WEBVIEW = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";

const userId = async (b: Browser) => ((await (await b.fetch("/api/me")).json()) as { account: { id: string } }).account.id;

/** Orca's tab signs in through a handoff the system browser confirms. */
async function signInOrca(h: ReturnType<typeof harness>, tab: Browser, system: Browser) {
  const handoff = (await (await tab.fetch("/auth/handoff", { method: "POST" })).json()) as { id: string; secret: string };
  await h.signIn(system, person("google", "ada@example.com"), `/auth/google/start?handoff=${handoff.id}`);
  await system.fetch("/auth/handoff/confirm", { method: "POST", body: new URLSearchParams({ id: handoff.id }) });
  const ready = await tab.fetch("/auth/handoff/poll", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: handoff.id, secret: handoff.secret }),
  });
  expect(ready.status).toBe(200);
}

describe("sessions know their device", () => {
  it("names a browser sign-in after the browser and its system", async () => {
    const h = harness();
    const b = h.browser(undefined, MAC_CHROME);
    await h.signIn(b, person("google", "ada@example.com"));

    const sessions = await listSessions(h.db, await userId(b), h.clock.now);
    expect(sessions).toEqual([
      { id: expect.any(String), label: "Chrome on macOS", kind: "browser", createdAt: h.clock.now, lastUsedAt: h.clock.now },
    ]);
  });

  it("names a sign-in from Orca's tab OrcaSlicer, by the tab's system, not the confirming browser", async () => {
    const h = harness();
    const tab = h.browser(undefined, MAC_WEBVIEW);
    await signInOrca(h, tab, h.browser(undefined, WIN_EDGE));

    const sessions = await listSessions(h.db, await userId(tab), h.clock.now);
    expect(sessions).toEqual([expect.objectContaining({ label: "OrcaSlicer on macOS", kind: "orca" })]);
  });

  it("stores the device name, not the User-Agent", async () => {
    const h = harness();
    await h.signIn(h.browser(undefined, MAC_CHROME), person("google", "ada@example.com"));
    const row = h.db.sqlite.prepare("SELECT * FROM sessions").get()!;
    expect(Object.values(row)).not.toContain(MAC_CHROME);
  });

  it("keeps the public id apart from the token", async () => {
    const h = harness();
    const b = h.browser(undefined, MAC_CHROME);
    await h.signIn(b, person("google", "ada@example.com"));
    const [s] = await listSessions(h.db, await userId(b), h.clock.now);
    const token = b.cookies.get("__Host-session")!;
    expect(s.id).not.toBe(token);
    expect(token).not.toContain(s.id);
    const row = h.db.sqlite.prepare("SELECT id, token_hash FROM sessions").get() as { id: string; token_hash: string };
    expect(row.id).not.toBe(row.token_hash);
  });

  it("records last use when /api/me renews, at most once a day", async () => {
    const h = harness();
    const b = h.browser(undefined, MAC_CHROME);
    await h.signIn(b, person("google", "ada@example.com"));
    const created = h.clock.now;
    const id = await userId(b);

    h.clock.now += DAY / 2;
    await b.fetch("/api/me");
    expect((await listSessions(h.db, id, h.clock.now))[0]).toMatchObject({ createdAt: created, lastUsedAt: created });

    h.clock.now += DAY;
    await b.fetch("/api/me");
    const used = h.clock.now;
    h.clock.now += 60_000;
    await b.fetch("/api/me");
    expect((await listSessions(h.db, id, h.clock.now))[0]).toMatchObject({ createdAt: created, lastUsedAt: used });
  });

  it("lists only that user's live sessions, most recently used first", async () => {
    const h = harness();
    const mac = h.browser(undefined, MAC_CHROME);
    await h.signIn(mac, person("google", "ada@example.com"));
    h.clock.now += 2 * DAY;
    const pc = h.browser(undefined, WIN_EDGE);
    await h.signIn(pc, person("github", "ada@example.com"));
    await h.signIn(h.browser(undefined, MAC_CHROME), person("google", "eve@example.com"));
    const expired = h.browser(undefined, WIN_EDGE);
    h.clock.now -= 100 * DAY;
    await h.signIn(expired, person("google", "ada@example.com"));
    h.clock.now += 100 * DAY;

    const labels = (await listSessions(h.db, await userId(mac), h.clock.now)).map((s) => s.label);
    expect(labels).toEqual(["Edge on Windows", "Chrome on macOS"]);
  });

  it("deletes a session by id, for its own user only", async () => {
    const h = harness();
    const mac = h.browser(undefined, MAC_CHROME);
    await h.signIn(mac, person("google", "ada@example.com"));
    const pc = h.browser(undefined, WIN_EDGE);
    await h.signIn(pc, person("google", "ada@example.com"));
    const eve = h.browser(undefined, MAC_CHROME);
    await h.signIn(eve, person("google", "eve@example.com"));
    const ada = await userId(mac);
    const pcSession = (await listSessions(h.db, ada, h.clock.now)).find((s) => s.label === "Edge on Windows")!;

    expect(await deleteUserSession(h.db, await userId(eve), pcSession.id)).toBe(false);
    expect((await pc.fetch("/api/me")).status).toBe(200);

    expect(await deleteUserSession(h.db, ada, pcSession.id)).toBe(true);
    expect((await pc.fetch("/api/me")).status).toBe(401);
    expect((await mac.fetch("/api/me")).status).toBe(200);
    expect(await deleteUserSession(h.db, ada, pcSession.id)).toBe(false);
  });
});

describe("/api/sessions", () => {
  type Listed = { id: string; label: string; current: boolean };
  const list = async (b: Browser) => ((await (await b.fetch("/api/sessions")).json()) as { sessions: Listed[] }).sessions;

  async function threeDevices() {
    const h = harness();
    const mac = h.browser(undefined, MAC_CHROME);
    await h.signIn(mac, person("google", "ada@example.com"));
    h.clock.now += DAY;
    const pc = h.browser(undefined, WIN_EDGE);
    await h.signIn(pc, person("google", "ada@example.com"));
    const tab = h.browser(undefined, MAC_WEBVIEW);
    await signInOrca(h, tab, h.browser(undefined, WIN_EDGE));
    const eve = h.browser(undefined, MAC_CHROME);
    await h.signIn(eve, person("google", "eve@example.com"));
    return { h, mac, pc, tab, eve };
  }

  it("lists the signed-in user's sessions and marks the caller's own", async () => {
    const { mac, pc } = await threeDevices();
    const fromMac = await list(mac);
    expect(fromMac.map((s) => s.label).sort()).toEqual(["Chrome on macOS", "Edge on Windows", "OrcaSlicer on macOS"]);
    expect(fromMac.filter((s) => s.current).map((s) => s.label)).toEqual(["Chrome on macOS"]);
    expect((await list(pc)).filter((s) => s.current).map((s) => s.label)).toEqual(["Edge on Windows"]);
    expect(JSON.stringify(fromMac)).not.toContain(mac.cookies.get("__Host-session"));
  });

  it("is 401 when signed out", async () => {
    const h = harness();
    const b = h.browser();
    expect((await b.fetch("/api/sessions")).status).toBe(401);
    expect((await b.fetch("/api/sessions", { method: "DELETE" })).status).toBe(401);
    expect((await b.fetch("/api/sessions/x", { method: "DELETE" })).status).toBe(401);
  });

  it("signs one device out: its next request is 401, the others stay", async () => {
    const { mac, pc, tab } = await threeDevices();
    const target = (await list(mac)).find((s) => s.label === "OrcaSlicer on macOS")!;
    expect((await mac.fetch(`/api/sessions/${target.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await tab.fetch("/api/me")).status).toBe(401);
    expect((await tab.fetch("/api/designs")).status).toBe(401);
    expect((await pc.fetch("/api/me")).status).toBe(200);
    expect((await mac.fetch(`/api/sessions/${target.id}`, { method: "DELETE" })).status).toBe(404);
  });

  it("won't sign out another user's session", async () => {
    const { mac, eve } = await threeDevices();
    const ada = (await list(mac)).find((s) => s.current)!;
    expect((await eve.fetch(`/api/sessions/${ada.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await mac.fetch("/api/me")).status).toBe(200);
  });

  it("signs out everywhere else, keeping the caller and other users", async () => {
    const { mac, pc, tab, eve } = await threeDevices();
    const res = await mac.fetch("/api/sessions", { method: "DELETE" });
    expect(await res.json()).toEqual({ removed: 2 });
    expect((await pc.fetch("/api/me")).status).toBe(401);
    expect((await tab.fetch("/api/me")).status).toBe(401);
    expect((await mac.fetch("/api/me")).status).toBe(200);
    expect((await eve.fetch("/api/me")).status).toBe(200);
    expect((await list(mac)).map((s) => s.label)).toEqual(["Chrome on macOS"]);
  });

  it("refuses a DELETE from another origin", async () => {
    const { mac, pc } = await threeDevices();
    const target = (await list(mac)).find((s) => s.label === "Edge on Windows")!;
    const evil = { method: "DELETE", headers: { Origin: "https://evil.example" } };
    expect((await mac.fetch(`/api/sessions/${target.id}`, evil)).status).toBe(403);
    expect((await mac.fetch("/api/sessions", evil)).status).toBe(403);
    expect((await pc.fetch("/api/me")).status).toBe(200);
  });
});

describe("deviceLabel", () => {
  it.each([
    [MAC_CHROME, "browser", "Chrome on macOS"],
    [WIN_EDGE, "browser", "Edge on Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0", "browser", "Firefox on Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15", "browser", "Safari on macOS"],
    ["Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 OPR/115.0.0.0", "browser", "Opera on Linux"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1", "browser", "Chrome on iOS"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36", "browser", "Chrome on Android"],
    [MAC_WEBVIEW, "orca", "OrcaSlicer on macOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0", "orca", "OrcaSlicer on Windows"],
    [MAC_WEBVIEW, "browser", "Browser on macOS"],
    ["", "browser", "Browser"],
    [null, "orca", "OrcaSlicer"],
  ] as const)("%s as %s is %s", (ua, kind, label) => {
    expect(deviceLabel(ua, kind)).toBe(label);
  });
});
