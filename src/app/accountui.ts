import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { GLYPHS } from "./accountglyphs.js";
import type { Account, Provider, accountClient } from "./account.js";
import type { AccountState } from "./accountstate.js";
import { SignInDialog } from "./components/SignInDialog/SignInDialog.js";
import { h, s } from "./dom.js";

/** The account UI from the locked artboard "FINAL · Accounts" (#330, #323). */

/** An icon drawn on the artboard's 16-unit grid. */
export function glyph(name: keyof typeof GLYPHS, size = 16): SVGSVGElement {
  const svg = s("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "aria-hidden": "true" });
  svg.innerHTML = GLYPHS[name];
  return svg;
}

export interface AccountUiDeps {
  state: AccountState;
  client: ReturnType<typeof accountClient>;
  /** In Orca's tab: the person finishes sign-in in a browser at `/link` with a code (ADR 0028). */
  orca: boolean;
  /** On the web: leave for the provider; the page comes back signed in. */
  signInHere(provider: Provider): void;
  /** In Orca: the browser finished; start syncing as this account. */
  signedIn(account: Account): void;
  signOut(): Promise<void>;
  /** Opens Settings › Devices (#338). */
  devices?(): void;
}

/** Opens the sign-in dialog over the page (`SignInDialog`); Escape or a click outside closes it. */
export function signInDialog(deps: AccountUiDeps) {
  const dim = h("div", { class: "scrim" });
  const root = createRoot(dim);
  const close = () => {
    root.unmount();
    dim.remove();
    document.removeEventListener("keydown", esc, true);
  };
  const esc = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    close();
  };
  dim.addEventListener("pointerdown", (e) => e.target === dim && close());
  document.addEventListener("keydown", esc, true);
  document.body.append(dim);
  root.render(createElement(SignInDialog, { client: deps.client, orca: deps.orca, signInHere: deps.signInHere, signedIn: deps.signedIn, close }));
}
