import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Session } from "../app/account.js";
import { createDevices } from "../app/devices.js";
import { NOW, clearBody, fakeAccount } from "./account.js";
import { example, HomeStory, saved, storyHome } from "./home.js";

/** The Settings tab (#338): its side list, the General card, and Devices while signed in. */
export default {
  title: "Settings/Settings",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

/** Home on its Settings tab, showing only its body (the side list and the cards), live as it re-renders. */
function card(opts: Parameters<typeof storyHome>[0] = {}, page?: "devices") {
  return () => {
    const home = storyHome(opts);
    const settings = (root: HTMLElement) => {
      [...root.querySelectorAll<HTMLButtonElement>("nav button[aria-current]")].find((b) => b.textContent === "Settings")!.click();
      if (page) home.openDevices();
      // Home stays around its body, as React handles events at its root (docs/adr/0031); the header is hidden.
      root.querySelector<HTMLElement>("header")!.style.display = "none";
    };
    return <HomeStory home={home} then={settings} />;
  };
}

const DAY = 86_400_000;
const SESSIONS: Session[] = [
  { id: "mac", label: "OrcaSlicer on macOS", kind: "orca", createdAt: NOW - 44 * DAY, lastUsedAt: NOW, current: true },
  { id: "win", label: "Chrome on Windows", kind: "browser", createdAt: NOW - 58 * DAY, lastUsedAt: NOW - DAY, current: false },
  { id: "pc", label: "OrcaSlicer on Windows", kind: "orca", createdAt: NOW - 77 * DAY, lastUsedAt: NOW - 12 * DAY, current: false },
  { id: "ios", label: "Safari on iOS", kind: "browser", createdAt: NOW - 85 * DAY, lastUsedAt: NOW - 62 * DAY, current: false },
];

/** Settings › Devices for Sam, against a server that answers with `sessions`. */
function devicesPage(sessions: Session[] = SESSIONS) {
  let list = structuredClone(sessions);
  const devices = createDevices({
    client: {
      sessions: async () => list,
      endSession: async (id) => void (list = list.filter((s) => s.id !== id)),
      endOtherSessions: async () => {
        const n = list.filter((s) => !s.current).length;
        list = list.filter((s) => s.current);
        return n;
      },
    },
    toast() {},
    sessionGone() {},
    now: () => NOW,
  });
  return card({ account: fakeAccount().state, devices }, "devices");
}
const rows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-device]")];
/** The button that reads `text`, if it shows. */
const button = (root: HTMLElement, text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === text);
const EVERYWHERE = "Sign out everywhere else";

export const Devices: StoryObj = {
  name: "Devices",
  render: devicesPage(),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(4));
    await expect(canvasElement.querySelector('[aria-label="Settings pages"] a[aria-current="page"]')?.textContent).toBe("Devices4");
    await expect(rows(canvasElement)[0].querySelector("b > span")?.textContent).toBe("This device");
    await expect(rows(canvasElement)[0].querySelector("button")).toBeNull();
    await expect(rows(canvasElement)[1].querySelector("b + span")?.textContent).toBe("Browser · Used yesterday · signed in Nov 18, 2025");
  },
};

export const SignOutOne: StoryObj = {
  name: "Devices · one signed out",
  render: devicesPage(),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(4));
    await userEvent.click(rows(canvasElement)[1].querySelector("button")!);
    await waitFor(() => expect(rows(canvasElement).map((r) => r.querySelector("b")!.firstChild!.textContent)).toEqual(["OrcaSlicer on macOS", "OrcaSlicer on Windows", "Safari on iOS"]));
  },
};

export const EverywhereElse: StoryObj = {
  name: "Devices · sign out everywhere else",
  render: devicesPage(),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(4));
    await userEvent.click(button(canvasElement, EVERYWHERE)!);
    const dlg = await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog]")!);
    await expect(dlg.querySelector("h3")?.textContent).toBe("Sign out 3 other devices?");
  },
};

/** Confirmed: the button says so while it works, then the dialog goes and only this device is left. */
export const EverywhereElseDone: StoryObj = {
  name: "Devices · signed out everywhere else",
  render: devicesPage(),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(4));
    await userEvent.click(button(canvasElement, EVERYWHERE)!);
    const go = await waitFor(() => document.querySelector<HTMLButtonElement>("[role=alertdialog] button:last-child") ?? Promise.reject(new Error("no dialog")));
    await expect(go.textContent).toBe("Sign out 3 devices");
    await userEvent.click(go);
    await waitFor(() => expect(document.querySelector("[data-scrim]")).toBeNull());
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(1));
    await expect(button(canvasElement, EVERYWHERE)).toBeUndefined();
  },
};

export const OnlyThisDevice: StoryObj = {
  name: "Devices · only this one",
  render: devicesPage(SESSIONS.slice(0, 1)),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(1));
    await expect(button(canvasElement, EVERYWHERE)).toBeUndefined();
  },
};

export const SignedOutList: StoryObj = {
  name: "Signed out: no Devices",
  render: card({ account: fakeAccount({ account: null }).state }),
  async play({ canvasElement }) {
    await waitFor(() => expect([...canvasElement.querySelectorAll('[aria-label="Settings pages"] > a')].map((n) => n.textContent)).toEqual(["General"]));
  },
};

export const Defaults: StoryObj = {
  name: "General",
  render: card(),
  async play({ canvasElement }) {
    await waitFor(() => expect(canvasElement.querySelectorAll("section[data-section]")).toHaveLength(5));
    await expect([...canvasElement.querySelectorAll("section[data-section] h3")].map((s) => s.textContent)).toEqual(["Printer bed", "Fit and clearance", "Walls", "Dividers", "Finish"]);
    await expect([...canvasElement.querySelectorAll("section[data-section]")].filter((s) => getComputedStyle(s).borderTopWidth === "1px"), "one card per section (#382)").toHaveLength(5);
    await expect([...canvasElement.querySelectorAll<HTMLElement>("button")].filter((b) => !b.closest("section, header")).map((b) => b.textContent), "the actions sit over the cards").toEqual(["Copy from a design…", "Reset"]);
    await expect([...canvasElement.querySelectorAll("section[data-section] button")].filter((b) => ["Copy from a design…", "Reset"].includes(b.textContent ?? "")), "no card holds them").toEqual([]);
    await expect(canvasElement.querySelector("nav a[data-on]")?.textContent, "the sub-list marks the card at the top").toBe("Printer bed");
    await expect(button(canvasElement, "Copy from a design…")?.disabled, "no designs to copy from").toBe(true);
  },
};

export const CopyFrom: StoryObj = {
  name: "Copy from a design",
  render: card({ designs: [saved("Cutlery tray", example("Cutlery tray")), saved("Spice rows", example("Spice rows"))] }),
  async play({ canvasElement }) {
    const copy = await waitFor(() => button(canvasElement, "Copy from a design…") ?? Promise.reject(new Error("no Copy button")));
    await userEvent.click(copy);
    await waitFor(() => expect([...document.querySelectorAll("[role=menu] [role^=menuitem]")].map((m) => m.textContent)).toEqual(["Cutlery tray", "Spice rows"]));
  },
};
