import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CSSProperties } from "react";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Account } from "../app/account.js";
import type { AccountState } from "../app/accountstate.js";
import { AccountSlot } from "../app/components/AccountSlot/AccountSlot.js";
import type { SyncStatus } from "../app/sync.js";
import { SAM, clearBody, deps, fakeAccount } from "./account.js";

/** Home's header account slot (#323): "Sign in", or the avatar with its status dot, tooltip and menu. */
export default {
  title: "Home/Header",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const BAR: CSSProperties = { display: "flex", justifyContent: "flex-end", padding: "16px 24px", borderBottom: "1px solid var(--line)" };
/** The slot at the right of a header bar, as Home places it. */
function slot(state: AccountState, signOut?: () => Promise<void>) {
  return (
    <div style={BAR}>
      <AccountSlot deps={deps(state, signOut && { signOut })} />
    </div>
  );
}
const signedIn = (status: SyncStatus, account: Account = SAM) => () => slot(fakeAccount({ status, account }).state);
const avatar = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;

export const SignedOut: StoryObj = {
  name: "Signed out",
  render: () => slot(fakeAccount({ account: null }).state),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector("button")?.textContent).toBe("Sign in");
  },
};

export const Synced: StoryObj = {
  name: "Signed in · synced",
  render: signedIn("synced"),
  async play({ canvasElement }) {
    await expect(avatar(canvasElement).querySelector('[data-status="synced"]')).not.toBeNull();
  },
};

export const Syncing: StoryObj = {
  name: "Signed in · syncing",
  render: signedIn("syncing"),
  async play({ canvasElement }) {
    await expect(avatar(canvasElement).querySelector('[data-status="syncing"]')).not.toBeNull();
  },
};

export const Offline: StoryObj = {
  name: "Signed in · offline",
  render: signedIn("offline"),
  async play({ canvasElement }) {
    await expect(avatar(canvasElement).querySelector('[data-status="offline"]')).not.toBeNull();
  },
};

export const Tooltip: StoryObj = {
  name: "Avatar tooltip",
  render: signedIn("synced"),
  async play({ canvasElement }) {
    await userEvent.hover(avatar(canvasElement));
    await expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Synced · just now");
  },
};

export const TooltipOffline: StoryObj = {
  name: "Avatar tooltip · offline",
  render: signedIn("offline"),
  async play({ canvasElement }) {
    await userEvent.hover(avatar(canvasElement));
    await expect(document.querySelector('[role="tooltip"]')?.textContent).toBe("Offline · changes sync when you’re back");
  },
};

export const Menu: StoryObj = {
  name: "Avatar menu open",
  render: signedIn("synced"),
  async play({ canvasElement }) {
    await userEvent.click(avatar(canvasElement));
    const menu = await waitFor(() => document.querySelector<HTMLElement>('[role="menu"]')!);
    await expect(menu.querySelector("[data-status]")?.textContent).toBe("Synced just now");
    await expect(menu.querySelector('[role="menuitem"]')?.textContent).toBe("Sign out");
  },
};

export const MenuDevices: StoryObj = {
  name: "Avatar menu · Devices",
  render: () => (
    <div style={BAR}>
      <AccountSlot deps={deps(fakeAccount().state, { devices() {} })} />
    </div>
  ),
  async play({ canvasElement }) {
    await userEvent.click(avatar(canvasElement));
    const menu = await waitFor(() => document.querySelector<HTMLElement>('[role="menu"]')!);
    await expect([...menu.querySelectorAll('[role="menuitem"]')].map((m) => m.textContent)).toEqual(["Devices", "Sign out"]);
  },
};

export const MenuSigningOut: StoryObj = {
  name: "Avatar menu · signing out",
  render: () => slot(fakeAccount().state, () => new Promise(() => {})),
  async play({ canvasElement }) {
    await userEvent.click(avatar(canvasElement));
    const out = await waitFor(() => document.querySelector<HTMLButtonElement>('[role="menu"] [role="menuitem"]')!);
    await userEvent.click(out);
    await waitFor(() => expect(document.querySelector('[role="menu"] [role="menuitem"]')?.textContent).toBe("Signing out…"));
  },
};

/** A picture that loads: a 1×1 SVG. */
const LOADS = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#c33"/></svg>')}`;
/** A picture that fails: not an image. */
const FAILS = "data:image/png;base64,AAAA";

export const Picture: StoryObj = {
  name: "Profile picture",
  render: signedIn("synced", { ...SAM, picture: LOADS }),
  async play({ canvasElement }) {
    const b = avatar(canvasElement);
    const img = b.querySelector("img")!;
    await expect(img.getAttribute("alt")).toBe("");
    await expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    await expect(b.getAttribute("aria-label"), "the button keeps its name").toBe("Account: Sam Rivera");
    await waitFor(() => expect(img.hidden, "shown once it loads").toBe(false));
    await expect(b.lastElementChild?.hasAttribute("data-status"), "the status dot stays on top").toBe(true);

    await userEvent.click(b);
    const menuImg = await waitFor(() => document.querySelector<HTMLImageElement>('[role="menu"] img')!);
    await waitFor(() => expect(menuImg.hidden, "the menu's avatar shows it too").toBe(false));
  },
};

export const PictureFails: StoryObj = {
  name: "Profile picture fails",
  render: signedIn("synced", { ...SAM, picture: FAILS }),
  async play({ canvasElement }) {
    const b = avatar(canvasElement);
    await waitFor(() => expect(b.querySelector("img"), "a picture that fails goes").toBeNull());
    await expect(b.textContent).toBe("SR");
  },
};

export const NoPicture: StoryObj = {
  name: "No picture",
  render: signedIn("synced"),
  async play({ canvasElement }) {
    const b = avatar(canvasElement);
    await expect(b.querySelector("img")).toBeNull();
    await expect(b.textContent).toBe("SR");
  },
};

export const EmailOnly: StoryObj = {
  name: "No name, email initial",
  render: signedIn("synced", { ...SAM, name: null }),
  async play({ canvasElement }) {
    await expect(avatar(canvasElement).textContent).toBe("S");
  },
};
