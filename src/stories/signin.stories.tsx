import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import type { AccountUiDeps } from "../app/accountui.js";
import { SignInScrim } from "../app/components/SignInDialog/SignInDialog.js";
import { clearBody, deps, fakeAccount, fakeClient, SAM } from "./account.js";

/** The sign-in dialog (#323): providers on the web; in Orca's tab, the code to type at `/link` (ADR 0028). */
export default {
  title: "Dialogs/Sign in",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

/** Opens the dialog drawn last again, for a play. */
let reopen = () => {};

/** The sign-in dialog over the page, as the header's "Sign in" opens it; closing it takes it off at once. */
function SignInDialog({ deps }: { deps: AccountUiDeps }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    reopen = () => setOpen(true);
  }, []);
  return open && <SignInScrim client={deps.client} orca={deps.orca} signInHere={deps.signInHere} signedIn={deps.signedIn} close={() => flushSync(() => setOpen(false))} />;
}

/** Opens the dialog over an empty page, with the server answering as `client` says. */
function open(client: ReturnType<typeof fakeClient>, orca = false, more: Partial<AccountUiDeps> = {}) {
  return () => <SignInDialog deps={deps(fakeAccount({ account: null }).state, { client, orca, ...more })} />;
}
/** The dialog, once React has drawn it. */
const dialog = () => document.querySelector<HTMLElement>("[role=dialog]");
const drawn = () => waitFor(() => dialog() ?? Promise.reject(new Error("no dialog")));

export const Providers: StoryObj = {
  name: "Providers",
  render: open(fakeClient({ providers: ["google", "github", "microsoft"] })),
  async play() {
    await waitFor(() => expect([...dialog()!.querySelectorAll("[data-provider]")].map((b) => b.textContent)).toEqual(["GContinue with Google", "GHContinue with GitHub", "MSContinue with Microsoft"]));
    await expect(dialog()!.querySelector<HTMLAnchorElement>("a")?.getAttribute("href")).toBe("/privacy");
    await waitFor(() => expect(document.activeElement?.textContent).toBe("GContinue with Google"));
  },
};

export const SomeProviders: StoryObj = {
  name: "Providers · only those set up",
  render: open(fakeClient({ providers: ["github"] })),
  async play() {
    await waitFor(() => expect(dialog()!.querySelectorAll("[data-provider]")).toHaveLength(1));
    await waitFor(() => expect(document.activeElement?.textContent).toBe("GHContinue with GitHub"));
  },
};

export const NoProviders: StoryObj = {
  name: "No providers set up",
  render: open(fakeClient({ providers: [] })),
  async play() {
    await waitFor(() => expect(dialog()!.querySelector("[data-providers]")?.textContent).toBe("Sign-in isn’t set up on this server."));
  },
};

/** Escape closes the dialog, and so does a click on the dimmed page around it. */
export const Closes: StoryObj = {
  name: "Closes",
  render: open(fakeClient({ providers: ["google"] })),
  async play() {
    await drawn();
    await userEvent.keyboard("{Escape}");
    await expect(document.querySelector("[data-scrim]")).toBeNull();
    reopen();
    await drawn();
    await userEvent.pointer({ keys: "[MouseLeft]", target: document.querySelector<HTMLElement>("[data-scrim]")! });
    await expect(document.querySelector("[data-scrim]")).toBeNull();
  },
};

export const OrcaStarting: StoryObj = {
  name: "Orca · getting a code",
  render: open(fakeClient(), true),
  async play() {
    await waitFor(() => expect(dialog()?.textContent).toContain("Getting a code…"));
  },
};

export const OrcaCode: StoryObj = {
  name: "Orca · code",
  render: open(fakeClient({ handoff: "waits" }), true),
  async play() {
    const code = await waitFor(() => dialog()?.querySelector<HTMLElement>('[aria-label^="Code "]') ?? Promise.reject(new Error("no code")));
    await expect(code.textContent).toBe("K7QP-42");
    await expect(code.getAttribute("aria-label")).toBe("Code K 7 Q P - 4 2");
    await expect(dialog()!.querySelector("[data-link]")?.textContent).toBe("drawers.exactfit.design/link");
    const copy = [...dialog()!.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Copy link")!;
    await expect(copy.textContent).toBe("Copy link");
    await waitFor(() => expect(document.activeElement).toBe(copy));
  },
};

/** The browser confirms: the dialog goes and the tab starts syncing as the account. */
const signedIn = fn();
export const OrcaSignedIn: StoryObj = {
  name: "Orca · signed in",
  render: open(fakeClient({ handoff: "confirms" }), true, { signedIn }),
  async play() {
    await waitFor(() => expect(signedIn).toHaveBeenCalledWith(SAM));
    await expect(document.querySelector("[data-scrim]")).toBeNull();
  },
};

export const OrcaExpired: StoryObj = {
  name: "Orca · code expired",
  render: open(fakeClient({ handoff: "expires" }), true),
  async play() {
    await waitFor(() => expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe("The code expired. Get a new one and try again."));
  },
};

export const OrcaUnreachable: StoryObj = {
  name: "Orca · server unreachable",
  render: open(fakeClient({ handoff: "unreachable" }), true),
  async play() {
    await waitFor(() => expect(dialog()?.querySelector("[role=alert]")?.textContent).toBe("Couldn’t reach the sign-in server. Check your connection and try again."));
  },
};

/** "Try again" asks for a new code: the server was unreachable, and answers the second time. */
function unreachableOnce() {
  const down = fakeClient({ handoff: "unreachable" });
  const up = fakeClient({ handoff: "waits" });
  let tries = 0;
  return { ...up, startHandoff: () => (tries++ ? up.startHandoff() : down.startHandoff()) } as ReturnType<typeof fakeClient>;
}
export const OrcaTryAgain: StoryObj = {
  name: "Orca · try again",
  render: () => open(unreachableOnce(), true)(),
  async play() {
    const again = await waitFor(() => [...(dialog()?.querySelectorAll<HTMLElement>("button") ?? [])].find((b) => b.textContent === "Try again") ?? Promise.reject(new Error("no Try again")));
    await userEvent.click(again);
    await waitFor(() => expect(dialog()?.querySelector('[aria-label^="Code "]')?.textContent).toBe("K7QP-42"));
    await expect(dialog()!.querySelector("[role=alert]")).toBeNull();
  },
};
