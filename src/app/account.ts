import type { Account, Provider } from "../worker/store.js";

export type { Account, Provider };

/**
 * The sign-in started from Orca's tab, which can't open the system browser: the person types
 * `code` at `page` in any browser, signs in there, and `wait` picks it up here (ADR 0028).
 */
export interface Handoff {
  /** Shown in the tab: typed at `page`, and shown again by the browser's confirm step. */
  code: string;
  /** `/link` on the app's own origin, without the scheme, to read and type: `drawers.exactfit.design/link`. */
  page: string;
  /** `/link` with the code filled in, for "Copy link". */
  url: string;
  /** Resolves with the account once the browser confirms, or null when the handoff expires. */
  wait(options?: { signal?: AbortSignal; intervalMs?: number }): Promise<Account | null>;
}

type Fetch = typeof fetch;

/** The account endpoints on the app's own origin (the Worker). */
export function accountClient(fetchImpl: Fetch = (...a) => fetch(...a)) {
  return {
    /** The signed-in account, or null. Each call renews the 90-day session. */
    async me(): Promise<Account | null> {
      const res = await fetchImpl("/api/me", { credentials: "same-origin" });
      if (res.status === 401) return null;
      if (!res.ok) throw new Error(`account: HTTP ${res.status}`);
      return ((await res.json()) as { account: Account }).account;
    },

    /** The providers this server has set up. */
    async providers(): Promise<Provider[]> {
      const res = await fetchImpl("/auth/providers");
      if (!res.ok) throw new Error(`providers: HTTP ${res.status}`);
      return ((await res.json()) as { providers: Provider[] }).providers;
    },

    /** In a browser: navigate here; the page comes back to `returnTo` signed in. */
    signInUrl(provider: Provider, returnTo = "/"): string {
      return `/auth/${provider}/start?return=${encodeURIComponent(returnTo)}`;
    },

    /** In Orca's tab, where providers block sign-in: start it here, finish it in a browser at `/link`. */
    async startHandoff(origin = location.origin): Promise<Handoff> {
      const res = await fetchImpl("/auth/handoff", { method: "POST", credentials: "same-origin" });
      if (!res.ok) throw new Error(`handoff: HTTP ${res.status}`);
      const h = (await res.json()) as { id: string; secret: string; code: string; expiresAt: number };
      return {
        code: h.code,
        page: `${new URL(origin).host}/link`,
        url: `${origin}/link?code=${encodeURIComponent(h.code)}`,
        async wait({ signal, intervalMs = 2000 } = {}) {
          for (;;) {
            signal?.throwIfAborted();
            const poll = await fetchImpl("/auth/handoff/poll", {
              method: "POST",
              credentials: "same-origin",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ id: h.id, secret: h.secret }),
              signal,
            });
            if (poll.status === 410) return null;
            if (poll.status === 200) return ((await poll.json()) as { account: Account }).account;
            if (poll.status !== 202) throw new Error(`handoff: HTTP ${poll.status}`);
            signal?.throwIfAborted();
            await new Promise<void>((resolve, reject) => {
              const t = setTimeout(resolve, intervalMs);
              signal?.addEventListener("abort", () => (clearTimeout(t), reject(signal.reason)), { once: true });
            });
          }
        },
      };
    },

    /** Ends the session on this machine. */
    async signOut(): Promise<void> {
      const res = await fetchImpl("/auth/signout", { method: "POST", credentials: "same-origin" });
      if (!res.ok) throw new Error(`sign out: HTTP ${res.status}`);
    },
  };
}
