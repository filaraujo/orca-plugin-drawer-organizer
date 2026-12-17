import type { Account, Provider } from "../worker/store.js";
import { hasHost, hostCall } from "./bridge.js";

export type { Account, Provider };

/** The sign-in started from Orca's tab: the system browser finishes it, and `wait` picks it up here. */
export interface Handoff {
  /** Opens in the system browser. */
  url: string;
  /** Shown in the tab; the browser asks the user to check it matches before it signs the tab in. */
  code: string;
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

    /** In Orca's tab, where providers block sign-in: start it here, finish it in the system browser. */
    async startHandoff(provider: Provider, origin = location.origin): Promise<Handoff> {
      const res = await fetchImpl("/auth/handoff", { method: "POST", credentials: "same-origin" });
      if (!res.ok) throw new Error(`handoff: HTTP ${res.status}`);
      const h = (await res.json()) as { id: string; secret: string; code: string; expiresAt: number };
      return {
        url: `${origin}/auth/${provider}/start?handoff=${encodeURIComponent(h.id)}`,
        code: h.code,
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

/**
 * Opens a URL outside the app. Orca's tab keeps a plain `window.open` inside itself (the #321
 * spike), so the host's `openUrl` asks the plugin to use the system browser; on the web it is
 * `window.open`, called before any await so the click still counts and no popup blocker stops it.
 */
export function openExternal(url: string): void {
  if (hasHost()) void hostCall("openUrl", { url }).catch(() => {});
  else window.open(url, "_blank", "noopener");
}
