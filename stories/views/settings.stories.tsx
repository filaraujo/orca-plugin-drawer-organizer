import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Session } from "../../src/app/account.js";
import { createDevices } from "../../src/app/devices.js";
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
      [...root.querySelectorAll<HTMLButtonElement>("header nav button")].find((b) => b.textContent === "Settings")!.click();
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
const rows = (root: HTMLElement) => {
  const list = within(root).queryByRole("list", { name: "Signed-in devices" });
  return list ? within(list).queryAllByRole("listitem") : [];
};
const everywhereElse = (root: HTMLElement) => within(root).queryByRole("button", { name: "Sign out everywhere else" });

export const Devices: StoryObj = {
  name: "Devices",
  render: devicesPage(),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(4));
    await expect(canvasElement.querySelector('nav[aria-label="Settings pages"] [aria-current="page"]')?.textContent).toBe("Devices4");
    await expect(within(rows(canvasElement)[0]).getByText("This device")).toBeVisible();
    await expect(rows(canvasElement)[0].querySelector("button")).toBeNull();
    await expect(within(rows(canvasElement)[1]).getByText("Browser · Used yesterday · signed in Nov 18, 2025")).toBeVisible();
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
    await userEvent.click(everywhereElse(canvasElement)!);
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
    await userEvent.click(everywhereElse(canvasElement)!);
    const go = await within(await within(document.body).findByRole("alertdialog")).findByRole("button", { name: "Sign out 3 devices" });
    await userEvent.click(go);
    await waitFor(() => expect(document.querySelector("[data-scrim]")).toBeNull());
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(1));
    await expect(everywhereElse(canvasElement)).toBeNull();
  },
};

export const OnlyThisDevice: StoryObj = {
  name: "Devices · only this one",
  render: devicesPage(SESSIONS.slice(0, 1)),
  async play({ canvasElement }) {
    await waitFor(() => expect(rows(canvasElement)).toHaveLength(1));
    await expect(everywhereElse(canvasElement)).toBeNull();
  },
};

export const SignedOutList: StoryObj = {
  name: "Signed out: no Devices",
  render: card({ account: fakeAccount({ account: null }).state }),
  async play({ canvasElement }) {
    await waitFor(() => expect([...canvasElement.querySelectorAll('nav[aria-label="Settings pages"] a:not([data-side-section])')].map((n) => n.textContent)).toEqual(["General"]));
  },
};

/** A card of General, one per section. */
const CARD = "section[data-section]";
const copyButton = (root: HTMLElement) => within(root).queryByRole<HTMLButtonElement>("button", { name: "Copy from a design…" });

export const Defaults: StoryObj = {
  name: "General",
  render: card(),
  async play({ canvasElement }) {
    await waitFor(() => expect(canvasElement.querySelectorAll(CARD), "one card per section (#382)").toHaveLength(5));
    await expect([...canvasElement.querySelectorAll(`${CARD} h3`)].map((s) => s.textContent)).toEqual(["Printer bed", "Fit and clearance", "Walls", "Dividers", "Finish"]);
    const cards = canvasElement.querySelector(CARD)!.parentElement!;
    await expect([...cards.firstElementChild!.querySelectorAll("button")].map((b) => b.textContent), "the actions sit over the cards").toEqual(["Copy from a design…", "Reset"]);
    await expect([...canvasElement.querySelectorAll(`${CARD} button`)].filter((b) => /^(Copy from a design…|Reset)$/.test(b.textContent)), "no card holds them").toHaveLength(0);
    await expect(canvasElement.querySelector("[data-side-section][data-on]")?.textContent, "the sub-list marks the card at the top").toBe("Printer bed");
    await expect(copyButton(canvasElement)?.disabled, "no designs to copy from").toBe(true);
  },
};

export const CopyFrom: StoryObj = {
  name: "Copy from a design",
  render: card({ designs: [saved("Cutlery tray", example("Cutlery tray")), saved("Spice rows", example("Spice rows"))] }),
  async play({ canvasElement }) {
    const copy = await waitFor(() => copyButton(canvasElement) ?? Promise.reject(new Error("no Copy button")));
    await userEvent.click(copy);
    await waitFor(() => expect([...document.querySelectorAll("[role=menu] [role^=menuitem]")].map((m) => m.textContent)).toEqual(["Cutlery tray", "Spice rows"]));
  },
};
