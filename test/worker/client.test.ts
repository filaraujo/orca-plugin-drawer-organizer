import { describe, expect, it } from "vitest";
import { accountClient } from "../../src/app/account.js";
import { harness, ORIGIN, person } from "./harness.js";

describe("the app's account client against the Worker", () => {
  it("signs Orca's tab in with the code typed at /link in a browser, then out", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    expect(await client.me()).toBeNull();

    const handoff = await client.startHandoff(ORIGIN);
    expect(handoff.code).toMatch(/^[A-Z0-9]{6}$/);
    expect(handoff.page).toBe("drawers.exactfit.design/link");
    expect(handoff.url).toBe(`${ORIGIN}/link?code=${handoff.code}`);

    const waiting = handoff.wait({ intervalMs: 1 });
    const system = h.browser();
    const choice = await (await system.fetch(new URL(handoff.url).pathname + new URL(handoff.url).search)).text();
    const start = /href="(\/auth\/github\/start[^"]+)"/.exec(choice)![1];
    await h.signIn(system, person("github", "ada@example.com"), start);
    await system.fetch("/auth/handoff/confirm", { method: "POST", body: new URLSearchParams({ id: new URL(start, ORIGIN).searchParams.get("handoff")! }) });
    expect(await waiting).toMatchObject({ email: "ada@example.com", providers: ["github"] });
    expect(await client.me()).toMatchObject({ email: "ada@example.com" });

    await client.signOut();
    expect(await client.me()).toBeNull();
  });

  it("names /link on the app's own origin, without the scheme, for a local server too", async () => {
    const h = harness();
    const tab = h.browser("http://localhost:8788");
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    const handoff = await client.startHandoff("http://localhost:8788");
    expect(handoff.page).toBe("localhost:8788/link");
    expect(handoff.url).toBe(`http://localhost:8788/link?code=${handoff.code}`);
  });

  it("gives null when the handoff expires", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    const handoff = await client.startHandoff(ORIGIN);
    h.clock.now += 11 * 60_000;
    expect(await handoff.wait({ intervalMs: 1 })).toBeNull();
  });

  it("stops waiting when aborted", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    const handoff = await client.startHandoff(ORIGIN);
    const stop = new AbortController();
    const waiting = handoff.wait({ signal: stop.signal, intervalMs: 50 });
    stop.abort(new Error("closed"));
    await expect(waiting).rejects.toThrow("closed");
  });

  it("builds a browser sign-in link back to the current page", () => {
    expect(accountClient().signInUrl("microsoft", "/guide/faq")).toBe("/auth/microsoft/start?return=%2Fguide%2Ffaq");
  });
});
