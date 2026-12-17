import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, waitFor } from "storybook/test";
import { signInDialog } from "../app/accountui.js";
import { h } from "../app/dom.js";
import { clearBody, deps, fakeAccount, fakeClient } from "./account.js";

/** The sign-in dialog (#323): providers on the web; in Orca's tab, the code to type at `/link` (ADR 0028). */
export default {
  title: "Dialogs/Sign in",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

/** Opens the dialog over an empty page, with the server answering as `client` says. */
function open(client: ReturnType<typeof fakeClient>, orca = false) {
  return () => {
    signInDialog(deps(fakeAccount({ account: null }).state, { client, orca }));
    return h("div");
  };
}
const dialog = () => document.querySelector<HTMLElement>(".dlg")!;

export const Providers: StoryObj = {
  name: "Providers",
  render: open(fakeClient({ providers: ["google", "github", "microsoft"] })),
  async play() {
    await waitFor(() => expect([...dialog().querySelectorAll(".prov")].map((b) => b.textContent)).toEqual(["GContinue with Google", "GHContinue with GitHub", "MSContinue with Microsoft"]));
    await expect(dialog().querySelector<HTMLAnchorElement>("a")?.getAttribute("href")).toBe("/privacy");
  },
};

export const SomeProviders: StoryObj = {
  name: "Providers · only those set up",
  render: open(fakeClient({ providers: ["github"] })),
  async play() {
    await waitFor(() => expect(dialog().querySelectorAll(".prov")).toHaveLength(1));
  },
};

export const NoProviders: StoryObj = {
  name: "No providers set up",
  render: open(fakeClient({ providers: [] })),
  async play() {
    await waitFor(() => expect(dialog().querySelector(".provs")?.textContent).toBe("Sign-in isn’t set up on this server."));
  },
};

export const OrcaStarting: StoryObj = {
  name: "Orca · getting a code",
  render: open(fakeClient(), true),
  async play() {
    await expect(dialog().textContent).toContain("Getting a code…");
  },
};

export const OrcaCode: StoryObj = {
  name: "Orca · code",
  render: open(fakeClient({ handoff: "waits" }), true),
  async play() {
    const code = await waitFor(() => dialog().querySelector<HTMLElement>(".code")!);
    await expect(code.textContent).toBe("K7QP-42");
    await expect(dialog().querySelector(".link")?.textContent).toBe("drawers.exactfit.design/link");
    await expect(dialog().querySelector(".dlg-acts .btn")?.textContent).toBe("Copy link");
  },
};

export const OrcaExpired: StoryObj = {
  name: "Orca · code expired",
  render: open(fakeClient({ handoff: "expires" }), true),
  async play() {
    await waitFor(() => expect(dialog().querySelector(".err")?.textContent).toBe("The code expired. Get a new one and try again."));
  },
};

export const OrcaUnreachable: StoryObj = {
  name: "Orca · server unreachable",
  render: open(fakeClient({ handoff: "unreachable" }), true),
  async play() {
    await waitFor(() => expect(dialog().querySelector(".err")?.textContent).toBe("Couldn’t reach the sign-in server. Check your connection and try again."));
  },
};
