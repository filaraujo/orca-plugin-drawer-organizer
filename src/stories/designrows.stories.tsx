import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { clearBody, fakeAccount, type Held } from "./account.js";
import { bedTooSmall, example, HomePart, rowsDrawn, saved, storyHome, type Saved } from "./home.js";

/** Home's "Your designs": a row per saved design, with its plan, size, tiles, warnings and sync marks. */
export default {
  title: "Home/Your designs",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const LIST = "[data-designs] > div:last-child";


/** The list of `designs`; `held` marks some Not synced, for a signed-in account unless `signedOut`. */
function list(designs: Saved[], held?: Record<string, Held>, signedOut = false) {
  return () => {
    const account = held && fakeAccount({ account: signedOut ? null : undefined, count: 20, held }).state;
    return <HomePart home={storyHome({ designs, account })} selector={LIST} width={860} />;
  };
}

const plain = () => [saved("Cutlery tray", example("Cutlery tray"), 0.2), saved("Junk drawer", example("Junk drawer"), 26), saved("Spice rows", example("Spice rows"), 24 * 9)];
const row = (root: HTMLElement, i = 0) => root.querySelectorAll<HTMLElement>("[data-design]")[i];

export const Rows: StoryObj = {
  name: "Rows",
  render: list(plain()),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(row(canvasElement).querySelector("[data-sub]")?.textContent).toMatch(/^380 × 300 × 60 mm · \d+ tiles$/);
    await expect(row(canvasElement).querySelector("[data-date]")?.textContent).toBe("12 min ago");
  },
};

export const Warnings: StoryObj = {
  name: "Warnings badge",
  render: list([saved("Sink drawer", bedTooSmall())]),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(row(canvasElement).querySelector("[data-badge]")?.textContent).toMatch(/^\d+$/);
  },
};

export const Unreadable: StoryObj = {
  name: "Can't read this file",
  render: list([saved("Old drawer", null)]),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(row(canvasElement).querySelector("[data-sub]")?.textContent).toBe("Can't read this file");
  },
};

export const Conflict: StoryObj = {
  name: "Conflict copy",
  render: list([saved("Sink drawer", example("Junk drawer")), saved("Sink drawer (conflict)", example("Junk drawer"), 3)]),
  async play({ canvasElement }) {
    await expect(row(canvasElement, 1).querySelector("[data-name] i")?.textContent).toBe("(conflict)");
  },
};

const marked = () => {
  const designs = [saved("Cutlery tray", example("Cutlery tray")), saved("Bits and drivers", example("Bits and drivers"))];
  return { designs, held: { [designs[1].id]: "not-synced" as const } };
};

/** Hovers the Not synced mark and checks its tooltip. */
const tipSays = (text: string) =>
  async function play({ canvasElement }: { canvasElement: HTMLElement }) {
    await rowsDrawn(canvasElement);
    await userEvent.hover(canvasElement.querySelector<HTMLElement>("[data-mark]")!);
    await expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(text);
  };

const pending = marked();
/** Signed in, not uploaded yet (offline, or before the next pass): any number of designs fit in an account (#398). */
export const NotSyncedNotUploaded: StoryObj = {
  name: "Not synced · not uploaded",
  render: list(pending.designs, pending.held),
  play: tipSays("Not uploaded · tries again on the next pass"),
};

const split = (() => {
  const designs = [saved("Bits and drivers", example("Bits and drivers"), 0.2), saved("Cutlery tray", example("Cutlery tray"), 26), saved("Big shop wall", example("Junk drawer"), 24 * 9)];
  return { designs, held: { [designs[0].id]: "not-synced" as const, [designs[2].id]: "too-large" as const } };
})();
/** Signed in: synced designs first, then the Not synced group under its sub-header, each row with only its reason. */
export const NotSyncedGroup: StoryObj = {
  name: "Not synced group",
  render: list(split.designs, split.held),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    const list = canvasElement.querySelector("[data-list]")!;
    const order = [...list.children].map((el) => (el.hasAttribute("data-group") ? "—" : el.querySelector("[data-name]")?.textContent));
    await expect(order).toEqual(["Cutlery tray", "—", "Bits and drivers", "Big shop wall"]);
    await expect(list.querySelector("[data-group]")?.textContent).toBe("Not synced · 2only on this machine");
    await expect([...list.querySelectorAll("[data-mark]")].map((m) => m.textContent)).toEqual(["Not uploaded", "Over 256 KB"]);
  },
};

const out = marked();
export const NotSyncedSignedOut: StoryObj = {
  name: "Not synced · signed out",
  render: list(out.designs, out.held, true),
  async play(ctx) {
    await tipSays("Signed out · syncs when you sign in")(ctx);
    await expect(ctx.canvasElement.querySelector("[data-group]")).toBeNull();
    await expect(ctx.canvasElement.querySelector("[data-mark]")?.textContent).toBe("Not synced");
  },
};

const big = marked();
export const TooLarge: StoryObj = {
  name: "Not synced · too large",
  render: list(big.designs, { [big.designs[1].id]: "too-large" }),
  play: tipSays("Over 256 KB · too large to sync"),
};

export const Menu: StoryObj = {
  name: "Row menu open",
  render: list(plain()),
  async play({ canvasElement }) {
    await userEvent.click(row(canvasElement).querySelector<HTMLElement>("[data-more]")!);
    await waitFor(() => expect([...document.querySelectorAll("[role=menu] [role^=menuitem]")].map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Delete"]));
  },
};

export const ConfirmDelete: StoryObj = {
  name: "Row menu · confirm delete",
  render: list(plain()),
  async play({ canvasElement }) {
    await userEvent.click(row(canvasElement).querySelector<HTMLElement>("[data-more]")!);
    const del = await waitFor(() => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")].find((m) => m.textContent === "Delete")!);
    await userEvent.click(del);
    await waitFor(() => expect([...document.querySelectorAll("[role=menu] [role^=menuitem]")].map((m) => m.textContent)).toContain("Confirm delete"));
  },
};

export const Renaming: StoryObj = {
  name: "Renaming",
  render: list(plain()),
  async play({ canvasElement }) {
    await userEvent.click(row(canvasElement).querySelector<HTMLElement>("[data-more]")!);
    const rename = await waitFor(() => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")].find((m) => m.textContent === "Rename")!);
    await userEvent.click(rename);
    await waitFor(() => expect(canvasElement.querySelector<HTMLInputElement>("input[data-name]")?.value).toBe("Cutlery tray"));
  },
};

export const NoDesigns: StoryObj = {
  name: "No designs yet",
  render: list([]),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector("[data-empty]")?.textContent).toBe("No designs yet");
  },
};

const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")];
const label = (m: HTMLElement) => (m.getAttribute("role") === "menuitemcheckbox" ? m.firstElementChild?.firstChild?.textContent : null) ?? m.textContent;
const openMenu = async (root: HTMLElement, i = 0) => {
  await rowsDrawn(root);
  await userEvent.click(row(root, i).querySelector<HTMLElement>("[data-more]")!);
  return waitFor(() => menuItems().find((m) => label(m) === "Sync")!);
};

/** Signed in, a synced design's menu has Sync, a switch set apart by separators, on (FINAL · Sync toggle, #379). */
export const SyncMenu: StoryObj = {
  name: "Row menu · Sync on",
  render: list(plain(), {}),
  async play({ canvasElement }) {
    const sync = await openMenu(canvasElement);
    await expect(menuItems().map(label)).toEqual(["Rename", "Duplicate", "Move to project", "Sync", "Delete"]);
    await expect(document.querySelectorAll("[role=menu] [role=separator]").length).toBe(2);
    await expect(sync.getAttribute("aria-checked")).toBe("true");
  },
};

/** Turning sync off asks first, naming the design; on confirm it moves to the Not synced group as Sync off. */
export const SyncOff: StoryObj = {
  name: "Row menu · turn Sync off",
  render: list(plain(), {}),
  async play({ canvasElement }) {
    await userEvent.click(await openMenu(canvasElement));
    const dlg = await waitFor(() => document.querySelector<HTMLElement>("[role=alertdialog]")!);
    await expect(dlg.querySelector("h3")?.textContent).toBe("Stop syncing “Cutlery tray”?");
    await userEvent.click([...dlg.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Stop syncing")!);
    await waitFor(() => expect(canvasElement.querySelector("[data-group]")).not.toBeNull());
    await expect(canvasElement.querySelector("[data-mark]")?.textContent).toBe("Sync off");
  },
};

/** Over 256 KB: Sync is off and greyed, the reason under it. */
export const SyncBlocked: StoryObj = {
  name: "Row menu · Sync blocked, over 256 KB",
  render: list(big.designs, { [big.designs[1].id]: "too-large" }),
  async play({ canvasElement }) {
    const sync = await openMenu(canvasElement, 1);
    await expect(sync.getAttribute("aria-checked")).toBe("false");
    await expect(sync.getAttribute("aria-disabled")).toBe("true");
    await expect(sync.querySelector("small")?.textContent).toBe("Over 256 KB");
  },
};

/** Signed out: no Sync item. */
export const SyncSignedOut: StoryObj = {
  name: "Row menu · signed out",
  render: list(out.designs, out.held, true),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await userEvent.click(row(canvasElement).querySelector<HTMLElement>("[data-more]")!);
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Delete"]));
    await expect(document.querySelector("[role=menu] [role=separator]")).toBeNull();
  },
};
