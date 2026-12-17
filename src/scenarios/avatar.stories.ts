import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Account } from "../app/account.js";
import { accountState } from "../app/accountstate.js";
import { accountHeader } from "../app/accountui.js";
import { h } from "../app/dom.js";
import type { SyncEvent } from "../app/sync.js";

export default { title: "Home/Account avatar", tags: ["play"] } satisfies Meta;

/** A picture that loads: a 1×1 SVG. */
const LOADS = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#c33"/></svg>')}`;
/** A picture that fails: not an image. */
const FAILS = "data:image/png;base64,AAAA";

/** The header avatar of a signed-in, synced account with `picture`. */
function header(picture: string | null): HTMLElement {
  const sync = {
    status: "synced" as const,
    count: 0,
    on: (_: (e: SyncEvent) => void) => () => {},
    notSynced: () => new Set<string>(),
    isNotSynced: () => false,
    isTooLarge: () => false,
  };
  const state = accountState(sync, { nameOf: () => undefined, toast: () => {} });
  const account: Account = { id: "u1", email: "sam@example.com", name: "Sam Rivera", picture, providers: ["google"] };
  state.signedIn(account, false);
  const deps = { state, client: {} as never, orca: false, signInHere() {}, signedIn() {}, signOut: async () => {} };
  return h("div", { style: "padding:24px" }, accountHeader(deps));
}

const button = (root: HTMLElement) => root.querySelector<HTMLButtonElement>("button.av")!;

export const Picture: StoryObj = {
  render: () => header(LOADS),
  async play({ canvasElement }) {
    const b = button(canvasElement);
    const img = b.querySelector("img")!;
    await expect(img.getAttribute("alt")).toBe("");
    await expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    await expect(b.getAttribute("aria-label"), "the button keeps its name").toBe("Account: Sam Rivera");
    await waitFor(() => expect(img.hidden, "shown once it loads").toBe(false));
    await expect(b.lastElementChild?.classList.contains("av-dot"), "the status dot stays on top").toBe(true);

    await userEvent.click(b);
    const menuImg = await waitFor(() => document.querySelector<HTMLImageElement>(".acct-who .av img")!);
    await waitFor(() => expect(menuImg.hidden, "the menu's avatar shows it too").toBe(false));
    await userEvent.keyboard("{Escape}");
  },
};

export const PictureFails: StoryObj = {
  render: () => header(FAILS),
  async play({ canvasElement }) {
    const b = button(canvasElement);
    await waitFor(() => expect(b.querySelector("img"), "a picture that fails goes").toBeNull());
    await expect(b.textContent).toBe("SR");
  },
};

export const NoPicture: StoryObj = {
  render: () => header(null),
  async play({ canvasElement }) {
    const b = button(canvasElement);
    await expect(b.querySelector("img")).toBeNull();
    await expect(b.textContent).toBe("SR");
  },
};
