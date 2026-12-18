import { describe, expect, it } from "vitest";
import { SessionGone, type Session } from "../src/app/account.js";
import { createDevices, signedInWords, usedWords } from "../src/app/devices.js";

const DAY = 86_400_000;
const now = new Date(2026, 11, 18, 15, 0).getTime();
const at = (daysBack: number, hour = 10) => {
  const d = new Date(now - daysBack * DAY);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
};
const session = (id: string, over: Partial<Session> = {}): Session => ({
  id,
  label: `Device ${id}`,
  kind: "browser",
  createdAt: at(30),
  lastUsedAt: at(1),
  current: false,
  ...over,
});

describe("Settings › Devices words (#338)", () => {
  it("says when a device was last used, by the day", () => {
    expect(usedWords({ current: true, lastUsedAt: at(5) }, now)).toBe("Active now");
    expect(usedWords({ current: false, lastUsedAt: at(0, 1) }, now)).toBe("Used today");
    expect(usedWords({ current: false, lastUsedAt: at(1, 23) }, now)).toBe("Used yesterday");
    expect(usedWords({ current: false, lastUsedAt: at(12) }, now)).toBe("Used 12 days ago");
    expect(usedWords({ current: false, lastUsedAt: at(62) }, now)).toBe("Used 2 months ago");
  });

  it("says when it signed in, with the year only when it isn't this one", () => {
    expect(signedInWords(new Date(2026, 11, 2).getTime(), now)).toBe("signed in Dec 2");
    expect(signedInWords(new Date(2025, 9, 30).getTime(), now)).toBe("signed in Oct 30, 2025");
  });
});

describe("the devices list", () => {
  function fake(list: Session[]) {
    const calls: string[] = [];
    const toasts: string[] = [];
    let gone = 0;
    let fail: Error | null = null;
    const client = {
      async sessions() {
        calls.push("list");
        if (fail) throw fail;
        return list;
      },
      async endSession(id: string) {
        calls.push(`end ${id}`);
        if (fail) throw fail;
      },
      async endOtherSessions() {
        calls.push("end others");
        if (fail) throw fail;
        return list.filter((s) => !s.current).length;
      },
    };
    const devices = createDevices({ client, toast: (t) => toasts.push(t), sessionGone: () => gone++, now: () => now });
    return { devices, calls, toasts, gone: () => gone, failWith: (e: Error) => (fail = e) };
  }

  it("signs one device out with no confirm, drops its row and names it in a toast", async () => {
    const f = fake([session("a", { current: true }), session("b", { label: "Chrome on Windows" }), session("c")]);
    await f.devices.load();
    await f.devices.end(f.devices.list![1]);
    expect(f.calls).toEqual(["list", "end b"]);
    expect(f.devices.list!.map((s) => s.id)).toEqual(["a", "c"]);
    expect(f.toasts).toEqual(["Signed out Chrome on Windows"]);
  });

  it("signs out everywhere else, keeping this device", async () => {
    const f = fake([session("a", { current: true }), session("b"), session("c")]);
    await f.devices.load();
    await f.devices.endOthers();
    expect(f.devices.list!.map((s) => s.id)).toEqual(["a"]);
    expect(f.toasts).toEqual(["Signed out 2 other devices"]);
  });

  it("keeps the row and says so when the sign-out can't reach the server", async () => {
    const f = fake([session("a", { current: true }), session("b", { label: "Safari on iOS" })]);
    await f.devices.load();
    f.failWith(new Error("offline"));
    await f.devices.end(f.devices.list![1]);
    expect(f.devices.list).toHaveLength(2);
    expect(f.toasts[0]).toMatch(/^Couldn’t sign out Safari on iOS/);
    expect(f.gone()).toBe(0);
  });

  it("runs the normal sign-out when this machine's own session is gone, and stops loading", async () => {
    const f = fake([session("a", { current: true })]);
    f.failWith(new SessionGone());
    await f.devices.load();
    expect(f.gone()).toBe(1);
    f.devices.ensure();
    expect(f.calls).toEqual(["list"]);
    f.devices.reset();
    f.devices.ensure();
    expect(f.calls).toEqual(["list", "list"]);
  });
});
