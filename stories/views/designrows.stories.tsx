import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { clearBody, fakeAccount, type Held } from "./account.js";
import { bedTooSmall, designRows, example, HomePart, moreOf, rowName, rowsDrawn, saved, storyHome, type Saved } from "./home.js";

/** Home's "Your designs": a row per saved design, with its plan, size, tiles, warnings and sync marks. */
export default {
  title: "Home/Your designs",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const LIST = 'div:has(> [data-list="designs"])';


/** The list of `designs`; `held` marks some Not synced, for a signed-in account unless `signedOut`. */
function list(designs: Saved[], held?: Record<string, Held>, signedOut = false) {
  return () => {
    const account = held && fakeAccount({ account: signedOut ? null : undefined, count: 20, held }).state;
    return <HomePart home={storyHome({ designs, account })} selector={LIST} width={860} />;
  };
}

const plain = () => [saved("Cutlery tray", example("Cutlery tray"), 0.2), saved("Junk drawer", example("Junk drawer"), 26), saved("Spice rows", example("Spice rows"), 24 * 9)];
const row = (root: HTMLElement, i = 0) => designRows(root)[i];
/** The Not synced group's sub-header, or null when the list isn't split. */
const group = (root: HTMLElement) => root.querySelector('[data-list="designs"] h3');
/** The marks on designs that aren't synced, each with a tooltip on hover and focus. */
const marks = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[data-not-synced] [data-mark]')];

export const Rows: StoryObj = {
  name: "Rows",
  render: list(plain()),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(within(row(canvasElement)).queryByText(/^380 × 300 × 60 mm · \d+ tiles$/)).not.toBeNull();
    await expect(within(row(canvasElement)).queryByText("12 min ago")).not.toBeNull();
  },
};

export const Warnings: StoryObj = {
  name: "Warnings badge",
  render: list([saved("Sink drawer", bedTooSmall())]),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(row(canvasElement).querySelector('[aria-label^="Open "] [title]')?.textContent).toMatch(/^\d+$/);
  },
};

export const Unreadable: StoryObj = {
  name: "Can't read this file",
  render: list([saved("Old drawer", null)]),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await expect(within(row(canvasElement)).queryByText("Can't read this file")).not.toBeNull();
  },
};

export const Conflict: StoryObj = {
  name: "Conflict copy",
  render: list([saved("Sink drawer", example("Junk drawer")), saved("Sink drawer (conflict)", example("Junk drawer"), 3)]),
  async play({ canvasElement }) {
    await expect(row(canvasElement, 1).querySelector("i")?.textContent).toBe("(conflict)");
  },
};

const marked = () => {
  const designs = [saved("Cutlery tray", example("Cutlery tray")), saved("Bits and drivers", example("Bits and drivers"))];
  return { designs, held: { [designs[1].id]: "not-synced" as const } };
};

/** Hovers the Not synced mark and checks its tooltip, and that the mark's description, for a screen reader, ends as the tip does. */
const tipSays = (text: string) =>
  async function play({ canvasElement }: { canvasElement: HTMLElement }) {
    await rowsDrawn(canvasElement);
    const describedBy = marks(canvasElement)[0].getAttribute("aria-describedby");
    await expect(describedBy).not.toBeNull();
    await expect(document.getElementById(describedBy!)?.textContent?.endsWith(text.split(" · ").at(-1)!)).toBe(true);
    await userEvent.hover(marks(canvasElement)[0]);
    await waitFor(() => expect(document.querySelector('[role="tooltip"]')?.textContent).toBe(text));
  };

const pending = marked();
/** Signed in, not uploaded yet (offline, or before the next pass): any number of designs fit in an account (#398). */
export const NotSyncedNotUploaded: StoryObj = {
  name: "Not synced · not uploaded",
  render: list(pending.designs, pending.held),
  play: tipSays("Not uploaded · tries again on the next pass"),
};

const keyed = marked();
let keyOpened: string[] = [];
/** Enter or Space on the mark shows its reason and keeps Home; only a mouse click goes on to open the design. */
export const NotSyncedMarkKeys: StoryObj = {
  name: "Not synced · keys stay on the mark",
  render: () => {
    keyOpened = [];
    const account = fakeAccount({ count: 20, held: keyed.held }).state;
    return <HomePart home={storyHome({ designs: keyed.designs, account, onOpen: (id) => keyOpened.push(id) })} selector={LIST} width={860} />;
  },
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    const mark = marks(canvasElement)[0];
    mark.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    await expect(keyOpened).toEqual([]);
    await userEvent.click(mark);
    await expect(keyOpened).toEqual([keyed.designs[1].id]);
  },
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
    const list = canvasElement.querySelector('[data-list="designs"]')!;
    const order = [...list.children].map((el) => (el.matches("h3") ? "—" : rowName(el as HTMLElement)));
    await expect(order).toEqual(["Cutlery tray", "—", "Bits and drivers", "Big shop wall"]);
    await expect(group(canvasElement)?.textContent).toBe("Not synced · 2only on this machine");
    await expect(marks(canvasElement).map((m) => m.textContent)).toEqual(["Not uploaded", "Over 256 KB"]);
  },
};

const out = marked();
export const NotSyncedSignedOut: StoryObj = {
  name: "Not synced · signed out",
  render: list(out.designs, out.held, true),
  async play(ctx) {
    await tipSays("Signed out · syncs when you sign in")(ctx);
    await expect(group(ctx.canvasElement)).toBeNull();
    await expect(marks(ctx.canvasElement)[0].textContent).toBe("Not synced");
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
    await userEvent.click(moreOf(row(canvasElement)));
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Delete"]));
  },
};

export const ConfirmDelete: StoryObj = {
  name: "Row menu · confirm delete",
  render: list(plain()),
  async play({ canvasElement }) {
    await userEvent.click(moreOf(row(canvasElement)));
    const del = await waitFor(() => menuItems().find((m) => m.textContent === "Delete")!);
    await userEvent.click(del);
    await waitFor(() => expect(menuItems().at(-1)?.textContent).toBe("Confirm delete"));
  },
};

export const Renaming: StoryObj = {
  name: "Renaming",
  render: list(plain()),
  async play({ canvasElement }) {
    await userEvent.click(moreOf(row(canvasElement)));
    const rename = await waitFor(() => menuItems().find((m) => m.textContent === "Rename")!);
    await userEvent.click(rename);
    await waitFor(() => expect(within(canvasElement).queryByRole<HTMLInputElement>("textbox", { name: "Design name" })?.value).toBe("Cutlery tray"));
  },
};

export const NoDesigns: StoryObj = {
  name: "No designs yet",
  render: list([]),
  async play({ canvasElement }) {
    await expect(within(canvasElement).queryByText("No designs yet")).not.toBeNull();
  },
};

const menuItems = () => [...document.querySelectorAll<HTMLElement>("[role=menu] [role^=menuitem]")];
const openMenu = async (root: HTMLElement, i = 0) => {
  await rowsDrawn(root);
  await userEvent.click(moreOf(row(root, i)));
  return within(document.body).findByRole("menuitemcheckbox", { name: /^Sync/ });
};

/** Signed in, a synced design's menu has Sync, a switch set apart by separators, on (FINAL · Sync toggle, #379). */
export const SyncMenu: StoryObj = {
  name: "Row menu · Sync on",
  render: list(plain(), {}),
  async play({ canvasElement }) {
    const sync = await openMenu(canvasElement);
    await expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Move to project", "Sync", "Delete"]);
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
    await waitFor(() => expect(group(canvasElement)).not.toBeNull());
    await expect(marks(canvasElement)[0].textContent).toBe("Sync off");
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

/** Signed out: no Sync item; Move to project greyed, saying why (#548). */
export const SyncSignedOut: StoryObj = {
  name: "Row menu · signed out",
  render: list(out.designs, out.held, true),
  async play({ canvasElement }) {
    await rowsDrawn(canvasElement);
    await userEvent.click(moreOf(row(canvasElement)));
    await waitFor(() => expect(menuItems().map((m) => m.textContent)).toEqual(["Rename", "Duplicate", "Move to projectSign in to move designs", "Delete"]));
    await expect(document.querySelector("[role=menu] [role=separator]")).toBeNull();
  },
};
