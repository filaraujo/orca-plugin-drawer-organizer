import { describe, expect, it } from "vitest";
import { harness, person, type Browser } from "./harness.js";

type H = ReturnType<typeof harness>;

/** Orca's tab starts a handoff; the person reads its code off the tab. */
async function begin(h: H) {
  const tab = h.browser();
  const handoff = (await (await tab.fetch("/auth/handoff", { method: "POST" })).json()) as { id: string; secret: string; code: string };
  const poll = () =>
    tab.fetch("/auth/handoff/poll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: handoff.id, secret: handoff.secret }) });
  return { handoff, poll };
}

const enter = (b: Browser, code: string, ip = "203.0.113.7") =>
  b.fetch(`/link?code=${encodeURIComponent(code)}`, { headers: { "CF-Connecting-IP": ip } });

/** The provider links on the page `/link` answers a good code with. */
const providerLinks = (html: string) => [...html.matchAll(/href="(\/auth\/[a-z]+\/start\?handoff=[^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));

describe("/link: entering Orca's code in a browser", () => {
  it("asks for the code", async () => {
    const res = await harness().browser().fetch("/link");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toMatch(/<form[^>]*action="\/link"/);
    expect(html).toContain('name="code"');
  });

  it("takes the code in any case and with spaces, then signs the tab in through the provider and the confirm step", async () => {
    const h = harness();
    const { handoff, poll } = await begin(h);
    const system = h.browser();
    const typed = ` ${handoff.code.slice(0, 3).toLowerCase()} ${handoff.code.slice(3)} `;
    const res = await enter(system, typed);
    expect(res.status).toBe(200);
    const page = await res.text();
    const links = providerLinks(page);
    for (const name of ["Google", "GitHub", "Microsoft"]) expect(page).toMatch(new RegExp(`aria-label="Continue with ${name}"[^>]*><svg`));
    expect(links).toEqual(["google", "github", "microsoft"].map((p) => `/auth/${p}/start?handoff=${encodeURIComponent(handoff.id)}`));

    const confirm = await h.signIn(system, person("github", "ada@example.com"), links[1]);
    const html = await confirm.text();
    expect(html).toContain("ada@example.com");
    expect(html).toContain(handoff.code);
    await system.fetch("/auth/handoff/confirm", { method: "POST", body: new URLSearchParams({ id: handoff.id }) });
    expect((await poll()).status).toBe(200);
  });

  it("asks again for an empty code", async () => {
    const h = harness();
    const res = await h.browser().fetch("/link?code=");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('name="code"');
  });

  it("turns away an unknown code with a plain error", async () => {
    const res = await enter(harness().browser(), "ZZZZZZ");
    expect(res.status).toBe(404);
    const html = await res.text();
    expect(html).toContain("Wrong or expired code");
    expect(providerLinks(html)).toEqual([]);
    expect(html).toContain('value="ZZZZZZ"');
  });

  it("turns away an expired code", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    h.clock.now += 11 * 60_000;
    expect((await enter(h.browser(), handoff.code)).status).toBe(404);
  });

  it("turns away a code someone has already signed in with", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    const first = h.browser();
    const links = providerLinks(await (await enter(first, handoff.code)).text());
    await h.signIn(first, person("google", "ada@example.com"), links[0]);
    expect((await enter(h.browser(), handoff.code)).status).toBe(404);
  });

  it("only lists the providers that are set up", async () => {
    const h = harness({ providers: ["google"] });
    const { handoff } = await begin(h);
    expect(providerLinks(await (await enter(h.browser(), handoff.code)).text())).toEqual([`/auth/google/start?handoff=${encodeURIComponent(handoff.id)}`]);
  });
});

describe("/link: wrong codes per IP", () => {
  it("allows 10 wrong codes in 10 minutes, then refuses even a right one from that IP", async () => {
    const h = harness();
    const { handoff } = await begin(h);
    const b = h.browser();
    for (let i = 0; i < 10; i++) expect((await enter(b, "ZZZZZZ")).status).toBe(404);
    const blocked = await enter(b, handoff.code);
    expect(blocked.status).toBe(429);
    expect(await blocked.text()).toContain("Too many");
    expect((await enter(b, handoff.code, "198.51.100.1")).status).toBe(200);
  });

  it("lets the IP try again after 10 minutes", async () => {
    const h = harness();
    const b = h.browser();
    for (let i = 0; i < 10; i++) await enter(b, "ZZZZZZ");
    h.clock.now += 10 * 60_000;
    const { handoff } = await begin(h);
    expect((await enter(b, handoff.code)).status).toBe(200);
  });

  it("are on /privacy, since they keep the IP", async () => {
    expect(await (await harness().browser().fetch("/privacy")).text()).toContain("IP address for 10 minutes");
  });

  it("doesn't count right codes", async () => {
    const h = harness();
    const b = h.browser();
    for (let i = 0; i < 12; i++) {
      const { handoff } = await begin(h);
      expect((await enter(b, handoff.code)).status).toBe(200);
    }
    expect((await enter(b, "ZZZZZZ")).status).toBe(404);
  });
});
