import { SessionGone, type Session } from "./account.js";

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

/** The devices as the card shows them: the list (null before the first load), a failed load, the rows signing out. */
export interface DevicesView {
  list: readonly Session[] | null;
  failed: boolean;
  busy: ReadonlySet<string>;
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
 * The signed-in devices, which `<DevicesCard>` lists. `load()` fetches the list; `on` hears every
 * change, so Settings can redraw its side list's count and the card.
 */
export function createDevices(deps: DevicesDeps) {
  const now = deps.now ?? Date.now;
  let list: Session[] | null = null;
  let failed = false;
  let loading: Promise<void> | null = null;
  const busy = new Set<string>();
  const listeners = new Set<() => void>();
  const snap = (): DevicesView => ({ list, failed, busy: new Set(busy) });
  let view = snap();
  const changed = () => {
    view = snap();
    listeners.forEach((l) => l());
  };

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

  return {
    /** The listed devices, or null before the first load. */
    get list(): readonly Session[] | null {
      return list;
    },
    /** What the card draws, a new object on every change (for `useSyncExternalStore`). */
    view: () => view,
    /** The clock the rows' "Used yesterday" and "signed in Dec 2" read. */
    now,
    load,
    /** Signs one other device out: no confirm, its row leaves and a toast names it. */
    end,
    /** Signs every other device out (the card asks first). */
    endOthers,
    /** Loads the list unless it's loaded, loading, or failed (then the card offers Try again). */
    ensure() {
      if (list === null && !failed && !loading) void load();
    },
    /** Forgets the list, as after signing out. */
    reset() {
      list = null;
      failed = false;
      changed();
    },
    on(listener: () => void): () => void {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}

export type Devices = ReturnType<typeof createDevices>;
