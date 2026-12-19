import { handleAuth } from "../../src/worker/auth.js";
import { handleDesigns } from "../../src/worker/designs.js";
import { handleProjects } from "../../src/worker/projects.js";
import type { OAuthProvider } from "../../src/worker/oauth.js";
import type { Identity, Provider } from "../../src/worker/store.js";
import { memoryD1 } from "./d1.js";

export const ORIGIN = "https://drawers.exactfit.design";
export const DAY = 86_400_000;

/** A provider that signs in whoever `as` names, by handing out one code per sign-in. */
function fakeProvider(name: Provider, people: Map<string, Identity>): OAuthProvider {
  return {
    authorizationURL(state, verifier) {
      const u = new URL(`https://idp.test/${name}/authorize`);
      u.searchParams.set("state", state);
      u.searchParams.set("verifier", verifier);
      return u;
    },
    async identify(code, verifier) {
      const who = people.get(code);
      if (!who || who.provider !== name || !verifier) throw new Error("bad code");
      return who;
    },
  };
}

/** One browser: its own cookies, sending requests to the Worker's account routes. */
export interface Browser {
  fetch(path: string, init?: RequestInit): Promise<Response>;
  cookies: Map<string, string>;
}

export function harness({ providers: on = ["google", "github", "microsoft"] as Provider[] } = {}) {
  const db = memoryD1();
  const people = new Map<string, Identity>();
  const clock = { now: Date.UTC(2026, 11, 17) };
  const providers: Partial<Record<Provider, OAuthProvider>> = Object.fromEntries(on.map((p) => [p, fakeProvider(p, people)]));

  async function serve(request: Request): Promise<Response> {
    const deps = { db, providers, now: () => clock.now };
    const res = (await handleAuth(request, deps)) ?? (await handleDesigns(request, deps)) ?? (await handleProjects(request, deps));
    return res ?? new Response("app", { status: 200 });
  }

  /** `userAgent` is the browser's User-Agent header, sent on every request. */
  function browser(origin = ORIGIN, userAgent?: string): Browser {
    const cookies = new Map<string, string>();
    return {
      cookies,
      async fetch(path, init = {}) {
        const headers = new Headers(init.headers);
        if (userAgent && !headers.has("User-Agent")) headers.set("User-Agent", userAgent);
        if (cookies.size) headers.set("Cookie", [...cookies].map(([k, v]) => `${k}=${v}`).join("; "));
        if (!["GET", "HEAD"].includes(init.method ?? "GET") && !headers.has("Origin")) headers.set("Origin", origin);
        const res = await serve(new Request(new URL(path, origin), { ...init, headers, redirect: "manual" }));
        for (const c of res.headers.getSetCookie()) {
          const [pair, ...attrs] = c.split("; ");
          const [k, v] = [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)];
          if (attrs.includes("Max-Age=0")) cookies.delete(k);
          else cookies.set(k, v);
        }
        return res;
      },
    };
  }

  /** Runs a provider sign-in in `b` up to the callback's response. */
  async function signIn(b: Browser, who: Identity, start = `/auth/${who.provider}/start`): Promise<Response> {
    const started = await b.fetch(start);
    if (started.status !== 302) return started;
    const state = new URL(started.headers.get("Location")!).searchParams.get("state")!;
    const code = `code-${people.size}`;
    people.set(code, who);
    return b.fetch(`/auth/${who.provider}/callback?code=${code}&state=${state}`);
  }

  return { db, clock, browser, signIn, serve };
}

export const person = (provider: Provider, email: string, more: Partial<Identity> = {}): Identity => ({
  provider,
  subject: `${provider}-${email}`,
  email,
  emailVerified: true,
  name: "Ada",
  picture: null,
  ...more,
});
