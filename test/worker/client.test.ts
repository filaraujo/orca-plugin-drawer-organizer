import { describe, expect, it } from "vitest";
import { accountClient } from "../../src/app/account.js";
import { harness, ORIGIN, person } from "./harness.js";

describe("the app's account client against the Worker", () => {
  it("signs Orca's tab in through the system browser, then out", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    expect(await client.me()).toBeNull();

    const handoff = await client.startHandoff("github", ORIGIN);
    expect(handoff.url).toMatch(new RegExp(`^${ORIGIN}/auth/github/start\\?handoff=`));
    expect(handoff.code).toMatch(/^[A-Z0-9]{6}$/);

    const waiting = handoff.wait({ intervalMs: 1 });
    const system = h.browser();
    await h.signIn(system, person("github", "ada@example.com"), new URL(handoff.url).pathname + new URL(handoff.url).search);
    await system.fetch("/auth/handoff/confirm", {
      method: "POST",
      body: new URLSearchParams({ id: new URL(handoff.url).searchParams.get("handoff")! }),
    });
    expect(await waiting).toMatchObject({ email: "ada@example.com", providers: ["github"] });
    expect(await client.me()).toMatchObject({ email: "ada@example.com" });

    await client.signOut();
    expect(await client.me()).toBeNull();
  });

  it("gives null when the handoff expires", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    const handoff = await client.startHandoff("google", ORIGIN);
    h.clock.now += 11 * 60_000;
    expect(await handoff.wait({ intervalMs: 1 })).toBeNull();
  });

  it("stops waiting when aborted", async () => {
    const h = harness();
    const tab = h.browser();
    const client = accountClient(((input: RequestInfo | URL, init?: RequestInit) => tab.fetch(String(input), init)) as typeof fetch);
    const handoff = await client.startHandoff("google", ORIGIN);
    const stop = new AbortController();
    const waiting = handoff.wait({ signal: stop.signal, intervalMs: 50 });
    stop.abort(new Error("closed"));
    await expect(waiting).rejects.toThrow("closed");
  });

  it("builds a browser sign-in link back to the current page", () => {
    expect(accountClient().signInUrl("microsoft", "/guide/faq")).toBe("/auth/microsoft/start?return=%2Fguide%2Ffaq");
  });
});
