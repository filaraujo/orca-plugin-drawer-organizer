import { SessionGone, type Session } from "./account.js";
import { glyph } from "./accountui.js";
import { h } from "./dom.js";

/** Settings › Devices, from the locked artboard "FINAL · Settings · Devices" (#338). */

export interface DevicesClient {
  sessions(): Promise<Session[]>;
  endSession(id: string): Promise<void>;
  endOtherSessions(): Promise<number>;
}

export interface DevicesDeps {
  client: DevicesClient;
  toast(text: string, kind?: "ok" | "err"): void;
  /** This machine's own session is gone (signed out from another device): run the normal sign-out. */
  sessionGone(): void;
  now?: () => number;
}

const DAY = 86_400_000;

/** Whole calendar days from `then` to `now`, in local time. */
function daysAgo(then: number, now: number): number {
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  };
  return Math.max(0, Math.round((day(now) - day(then)) / DAY));
}

/** "Active now" for this device; otherwise when it was last used, by the day (the server records use once a day). */
export function usedWords(s: Pick<Session, "current" | "lastUsedAt">, now: number): string {
  if (s.current) return "Active now";
  const d = daysAgo(s.lastUsedAt, now);
  if (d === 0) return "Used today";
  if (d === 1) return "Used yesterday";
  if (d < 45) return `Used ${d} days ago`;
  const m = Math.round(d / 30);
  return m < 12 ? `Used ${m} months ago` : "Used over a year ago";
}

/** "signed in Dec 2", with the year when it isn't this one. */
export function signedInWords(createdAt: number, now: number): string {
  const d = new Date(createdAt);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return `signed in ${d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })}`;
}

export const kindWord = (s: Pick<Session, "kind">) => (s.kind === "orca" ? "Orca" : "Browser");

/**
 * The signed-in devices and the card that lists them. `load()` fetches the list; `on` hears every
 * change, so Settings can redraw its side list's count and the card.
 */
export function createDevices(deps: DevicesDeps) {
  const now = deps.now ?? Date.now;
  let list: Session[] | null = null;
  let failed = false;
  let loading: Promise<void> | null = null;
  const busy = new Set<string>();
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((l) => l());

  function gone(e: unknown): boolean {
    if (!(e instanceof SessionGone)) return false;
    list = null;
    failed = true;
    deps.sessionGone();
    return true;
  }

  function load(): Promise<void> {
    loading ??= deps.client
      .sessions()
      .then(
        (s) => {
          list = s;
          failed = false;
        },
        (e) => {
          if (!gone(e)) failed = true;
        },
      )
      .finally(() => {
        loading = null;
        changed();
      });
    return loading;
  }

  async function end(s: Session) {
    busy.add(s.id);
    changed();
    try {
      await deps.client.endSession(s.id);
      list = list?.filter((x) => x.id !== s.id) ?? null;
      deps.toast(`Signed out ${s.label}`);
    } catch (e) {
      if (!gone(e)) deps.toast(`Couldn’t sign out ${s.label}. Check your connection and try again.`, "err");
    } finally {
      busy.delete(s.id);
      changed();
    }
  }

  async function endOthers() {
    try {
      const n = await deps.client.endOtherSessions();
      list = list?.filter((x) => x.current) ?? null;
      deps.toast(n === 1 ? "Signed out 1 other device" : `Signed out ${n} other devices`);
    } catch (e) {
      if (!gone(e)) deps.toast("Couldn’t sign out the other devices. Check your connection and try again.", "err");
    } finally {
      changed();
    }
  }

  function row(s: Session): HTMLElement {
    return h(
      "div",
      { class: "dv" },
      h("span", { class: "di" }, glyph(s.kind === "orca" ? "orca" : "browser", 18)),
      h(
        "span",
        { class: "dn" },
        h("b", {}, s.label, s.current && h("span", { class: "me" }, "This device")),
        h("span", { class: "muted" }, `${kindWord(s)} · ${usedWords(s, now())} · ${signedInWords(s.createdAt, now())}`),
      ),
      !s.current &&
        h(
          "button",
          { type: "button", class: "btn soft sm", disabled: busy.has(s.id), "aria-label": `Sign out ${s.label}`, onClick: () => void end(s) },
          "Sign out",
        ),
    );
  }

  /** The Devices card for the account `email`. */
  function card(email: string): HTMLElement {
    const others = list?.filter((s) => !s.current).length ?? 0;
    const body: HTMLElement[] = [];
    if (list) body.push(...list.map(row));
    else if (failed)
      body.push(
        h(
          "div",
          { class: "dv-msg" },
          h("span", {}, "Couldn’t load your devices. Check your connection."),
          h("button", { type: "button", class: "btn soft sm", onClick: () => void load() }, "Try again"),
        ),
      );
    else body.push(h("div", { class: "dv-msg" }, "Loading devices…"));
    return h(
      "section",
      { class: "card" },
      h(
        "div",
        { class: "head" },
        h("h2", { class: "h2" }, "Devices"),
        others > 0 &&
          h("div", { class: "acts" }, h("button", { type: "button", class: "btn", onClick: () => confirmOthers(others, () => endOthers()) }, "Sign out everywhere else")),
      ),
      h(
        "p",
        { class: "s13 dv-intro" },
        `Where you’re signed in as ${email}. A device you sign out loses access now, and its synced designs leave it the next time it opens.`,
      ),
      h("div", { class: "dvs" }, body),
    );
  }

  return {
    /** The listed devices, or null before the first load. */
    get list(): readonly Session[] | null {
      return list;
    },
    load,
    /** Signs one other device out: no confirm, its row leaves and a toast names it. */
    end,
    /** Signs every other device out (the card asks first). */
    endOthers,
    /** Loads the list unless it's loaded, loading, or failed (then the card offers Try again). */
    ensure() {
      if (list === null && !failed && !loading) void load();
    },
    card,
    /** Forgets the list, as after signing out. */
    reset() {
      list = null;
      failed = false;
    },
    on(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Devices = ReturnType<typeof createDevices>;

/** "Sign out N other devices?": the one action on this page that asks first. */
export function confirmOthers(n: number, ok: () => Promise<void>) {
  const dlg = h("div", { class: "dlg", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "dv-confirm-h" });
  const dim = h("div", { class: "scrim" }, dlg);
  const close = () => {
    dim.remove();
    document.removeEventListener("keydown", esc, true);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    close();
  };
  dim.addEventListener("pointerdown", (e) => e.target === dim && close());
  document.addEventListener("keydown", esc, true);
  const what = n === 1 ? "1 other device" : `${n} other devices`;
  const go = h(
    "button",
    {
      type: "button",
      class: "btn pri",
      onClick: async () => {
        go.disabled = true;
        go.textContent = "Signing out…";
        await ok();
        close();
      },
    },
    n === 1 ? "Sign out 1 device" : `Sign out ${n} devices`,
  );
  dlg.replaceChildren(
    h("h3", { id: "dv-confirm-h" }, `Sign out ${what}?`),
    h(
      "span",
      { class: "s13" },
      `${n === 1 ? "It loses" : "They lose"} access to your account now. ${n === 1 ? "Its synced designs leave it the next time it opens" : "Their synced designs leave them the next time each one opens"}. This device stays signed in.`,
    ),
    h("div", { class: "dlg-acts end" }, h("button", { type: "button", class: "btn ghost", onClick: close }, "Cancel"), go),
  );
  document.body.append(dim);
  go.focus();
}
