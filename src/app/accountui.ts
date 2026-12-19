import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { GLYPHS } from "./accountglyphs.js";
import type { Account, Provider, accountClient } from "./account.js";
import type { AccountState } from "./accountstate.js";
import { SignInDialog } from "./components/SignInDialog/SignInDialog.js";
import { h, popMenu, s } from "./dom.js";
import type { SyncStatus } from "./sync.js";

/** The account UI from the locked artboard "FINAL · Accounts" (#330, #323). */

/** An icon drawn on the artboard's 16-unit grid. */
export function glyph(name: keyof typeof GLYPHS, size = 16): SVGSVGElement {
  const svg = s("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "aria-hidden": "true" });
  svg.innerHTML = GLYPHS[name];
  return svg;
}

const STATUS_GLYPH: Record<Exclude<SyncStatus, "signed-out">, keyof typeof GLYPHS> = { synced: "check", syncing: "syncing", offline: "offline" };

let tipEl: HTMLElement | null = null;
/** A dark hover tooltip under `el`, outside any clipping box. `text` is read on each hover. */
export function tip(el: HTMLElement, text: () => string | null, align: "left" | "right" = "left") {
  const show = () => {
    const t = text();
    if (!t) return;
    tipEl ??= h("div", { class: "tip", role: "tooltip" });
    tipEl.textContent = t;
    document.body.append(tipEl);
    const r = el.getBoundingClientRect();
    tipEl.style.top = `${r.bottom + 6}px`;
    if (align === "left") {
      tipEl.style.left = `${Math.max(8, r.left)}px`;
      tipEl.style.right = "";
    } else {
      tipEl.style.left = "";
      tipEl.style.right = `${Math.max(8, document.documentElement.clientWidth - r.right)}px`;
    }
  };
  const hide = () => tipEl?.remove();
  el.addEventListener("pointerenter", show);
  el.addEventListener("pointerleave", hide);
  el.addEventListener("focus", show);
  el.addEventListener("blur", hide);
  el.addEventListener("click", hide);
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

/**
 * The avatar's face: the initials, covered by the provider's profile picture once it loads.
 * A picture that fails goes, and the initials stay.
 */
function face(state: AccountState): (string | HTMLElement)[] {
  const { initials, account } = state.view;
  if (!account?.picture) return [initials];
  const img = document.createElement("img");
  img.className = "av-img";
  img.alt = "";
  img.referrerPolicy = "no-referrer";
  img.hidden = true;
  img.addEventListener("load", () => (img.hidden = false));
  img.addEventListener("error", () => img.remove());
  img.src = account.picture;
  return [initials, img];
}

function avatar(state: AccountState, cls = "av"): HTMLElement {
  return h("span", { class: cls, "aria-hidden": "true" }, ...face(state));
}

/** The header's account slot: "Sign in", or the avatar with its status dot, tooltip and menu. */
export function accountHeader(deps: AccountUiDeps): HTMLElement {
  const slot = h("div", { class: "acct" });
  let shown: Account | null | undefined;
  let btn: HTMLElement | null = null;
  let dot: HTMLElement | null = null;
  const render = () => {
    const { account } = deps.state.view;
    if (account !== shown) {
      shown = account;
      btn = null;
      if (!account) {
        slot.replaceChildren(h("button", { type: "button", class: "btn signin", onClick: () => signInDialog(deps) }, "Sign in"));
        return;
      }
      const b = h("button", { type: "button", class: "av", "aria-label": `Account: ${account.name ?? account.email}`, "aria-haspopup": "menu" });
      tip(b, () => (b.getAttribute("aria-expanded") === "true" ? null : deps.state.status().tip), "right");
      b.addEventListener("click", () => accountMenu(b, deps));
      b.append(...face(deps.state));
      dot = null;
      slot.replaceChildren((btn = b));
    }
    if (!btn) return;
    const { status } = deps.state.status();
    const next = status === "signed-out" ? null : h("span", { class: `av-dot ${status}` }, glyph(STATUS_GLYPH[status], 10));
    if (dot) dot.replaceWith(...(next ? [next] : []));
    else if (next) btn.append(next);
    dot = next;
  };
  deps.state.on(render);
  render();
  return slot;
}

function accountMenu(anchor: HTMLElement, deps: AccountUiDeps) {
  const account = deps.state.view.account;
  if (!account) return;
  let leaving = false;
  const close = popMenu(
    anchor,
    (close, refresh) => {
      const st = deps.state.status();
      return [
        h(
          "div",
          { class: "acct-who" },
          avatar(deps.state),
          h("span", { class: "col0" }, h("span", { class: "who-name" }, account.name ?? account.email), h("span", { class: "muted" }, account.email)),
        ),
        h("div", { class: "sep" }),
        h("div", { class: `acct-status ${st.status}` }, glyph(st.status === "synced" ? "cloudCheck" : st.status === "offline" ? "offline" : "syncing"), st.menu),
        h("div", { class: "sep" }),
        ...(deps.devices ? [h(
            "button",
            {
              type: "button",
              class: "mi",
              role: "menuitem",
              onClick: () => {
                close();
                deps.devices!();
              },
            },
            glyph("devices"),
            "Devices",
          )] : []),
        h(
          "button",
          {
            type: "button",
            class: "mi",
            role: "menuitem",
            disabled: leaving,
            onClick: async () => {
              leaving = true;
              refresh();
              try {
                await deps.signOut();
              } finally {
                close();
              }
            },
          },
          leaving ? "Signing out…" : "Sign out",
        ),
      ];
    },
    "menu acct-menu",
    { width: 300 },
  );
  const off = deps.state.on(() => {
    if (!anchor.isConnected || !deps.state.view.account) {
      off();
      close();
    }
  });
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

/** Above "Your designs": the first sign-in's upload, then its result (First sign-in · A). */
export function syncStrip(state: AccountState, showThem: () => void): HTMLElement | null {
  const { upload, result } = state.view;
  if (upload) {
    return h(
      "div",
      { class: "strip up", role: "status" },
      h(
        "div",
        { class: "strip-line" },
        h("span", { class: "ok" }, glyph("syncing")),
        h("span", { class: "strong" }, "Uploading your designs"),
        h("span", { class: "grow" }),
        h("span", { class: "muted" }, `${upload.done} of ${upload.total}`),
      ),
      h("div", { class: "bar" }, h("span", { style: `width:${upload.total ? (100 * upload.done) / upload.total : 0}%` })),
    );
  }
  if (result) {
    const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
    return h(
      "div",
      { class: "strip", role: "status" },
      h("span", { class: "ok" }, glyph("cloudCheck")),
      h("span", { class: "grow" }, h("b", {}, `${n(result.synced, "design", "designs")} synced.`), ` ${result.left} ${result.left === 1 ? "stays" : "stay"} on this machine only.`),
      h("button", { type: "button", class: "btn sm soft", onClick: showThem }, "Show them"),
      h("button", { type: "button", class: "ib ghost sm", "aria-label": "Dismiss", onClick: () => state.dismissResult() }, glyph("close")),
    );
  }
  return null;
}

/**
 * "Not synced" on a design row's size line (Design rows · A), with why on hover. Under the Not
 * synced sub-header, `reasonOnly` shows just the reason ("Over 256 KB"), as the heading says the rest.
 */
export function notSyncedMark(why: string, reasonOnly = false): HTMLElement {
  const mark = h("span", { class: "ns", tabindex: "0" }, glyph("offline", 12), reasonOnly ? why.split(" · ")[0] : "Not synced");
  tip(mark, () => why);
  return mark;
}

/**
 * The Sync item in a design's ⋯ menu, set apart by separators (FINAL · Sync toggle, #379): a switch,
 * on when the design is in the account. When it can't turn on, it's greyed with the reason under it.
 */
export function syncMenuItems(item: { on: boolean; blocked: string | null }, toggle: () => void): HTMLElement[] {
  const off = !item.on && !!item.blocked;
  const el = h(
    "button",
    { type: "button", class: `mi sw-mi${off ? " off" : ""}`, role: "menuitemcheckbox", "aria-checked": String(item.on), "aria-disabled": off ? "true" : undefined, onClick: () => off || toggle() },
    h("span", { class: "sw-l" }, "Sync", off && h("small", {}, item.blocked)),
    h("span", { class: `sw${item.on ? " on" : ""}`, "aria-hidden": "true" }),
  );
  return [h("div", { class: "sep" }), el, h("div", { class: "sep" })];
}

/**
 * Asks before turning sync off for a design: it leaves every other machine (#379), and its project
 * when it's in one (#399).
 */
export function confirmSyncOff(name: string, ok: () => void, project?: string) {
  const dlg = h("div", { class: "dlg", role: "alertdialog", "aria-modal": "true", "aria-labelledby": "so-confirm-h" });
  const dim = h("div", { class: "scrim" }, dlg);
  const close = () => {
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
  const go = h("button", { type: "button", class: "btn pri", onClick: () => (close(), ok()) }, "Stop syncing");
  dlg.replaceChildren(
    h("h3", { id: "so-confirm-h" }, `Stop syncing “${name}”?`),
    h("span", { class: "s13" }, project ? `It leaves ${project} and will only be available on this device.` : "It leaves your other machines and stays on this one."),
    h("div", { class: "dlg-acts end" }, h("button", { type: "button", class: "btn ghost", onClick: close }, "Cancel"), go),
  );
  document.body.append(dim);
  go.focus();
}

/** The sub-header over the Not synced group (FINAL · Home groups, #378). */
export function notSyncedHeading(n: number): HTMLElement {
  return h("h3", { class: "d-group" }, glyph("offline", 12), `Not synced · ${n}`, h("span", { class: "hint" }, "only on this machine"));
}

/** A conflict copy's name, with "(conflict)" in grey (Design rows · A). */
export function designName(name: string): (string | HTMLElement)[] {
  const m = /^(.*) \(conflict\)$/.exec(name);
  return m ? [m[1], " ", h("i", {}, "(conflict)")] : [name];
}
