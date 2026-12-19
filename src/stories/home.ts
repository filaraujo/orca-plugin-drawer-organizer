import { DEFAULTS, loadDesign, type Design, type UserDefaults } from "../core/index.js";
import type { AccountState } from "../app/accountstate.js";
import { createElement } from "react";
import { h } from "../app/dom.js";
import { HomeScreen } from "../app/components/Home/Home.js";
import { createHome, type SavedDesign } from "../app/home.js";
import { createRouter } from "../app/router.js";
import { mount } from "./mount.js";
import type { Devices } from "../app/devices.js";
import { TEMPLATES } from "../app/templates.js";
import { expect, waitFor } from "storybook/test";
import { deps as accountDeps } from "./account.js";

/** An example's design, by name ("Cutlery tray"), as a fresh copy. */
export function example(name: string): Design {
  const t = TEMPLATES.find((x) => x.name === name);
  if (!t) throw new Error(`no example ${name}`);
  return loadDesign(t.text);
}

/** The cutlery tray on a bed smaller than its compartments: forced seams, and tiles with problems. */
export function bedTooSmall(): Design {
  const d = example("Cutlery tray");
  d.bed = { w: 120, d: 120 };
  return d;
}

/** A saved design in the fake store: what the list shows, and what opening it reads (`null`: the file can't be read). */
export interface Saved extends SavedDesign {
  design: Design | null;
}

let next = 0;
export function saved(name: string, design: Design | null, hoursAgo = 2): Saved {
  return { id: `s${++next}`, name, modified: Date.now() - hoursAgo * 3_600_000, design };
}

/**
 * Home as the app mounts it, with designs from a fake store instead of the host, and its router
 * in memory: the tabs switch views in place. `account` adds the header slot and the marks.
 */
export function mountHome(opts: { designs?: Saved[]; account?: AccountState; devices?: Devices; host?: boolean; intro?: boolean; defaults?: Partial<UserDefaults> } = {}) {
  let defaults = { ...structuredClone(DEFAULTS), ...opts.defaults } as UserDefaults;
  const list = opts.designs ?? [];
  const home = createHome({
    host: opts.host ?? true,
    intro: opts.intro ?? false,
    defaults: () => defaults,
    setDefaults(d) {
      defaults = d;
      home.defaultsChanged();
    },
    create() {},
    open() {},
    openFile() {},
    read: async (id) => {
      const d = list.find((x) => x.id === id)?.design;
      if (!d) throw new Error("can't read");
      return structuredClone(d);
    },
    rename() {},
    duplicate() {},
    remove() {},
    router: createRouter(false),
    toast() {},
    account: opts.account && { state: opts.account, ui: accountDeps(opts.account), devices: opts.devices },
  });
  home.show(list.map(({ id, name, modified }) => ({ id, name, modified })));
  const root = mount(createElement(HomeScreen, { home }));
  return { root, home };
}

/**
 * One part of a mounted Home (the real element, still live), on the page's background. Home stays
 * mounted around it, as React handles events at its roots (docs/adr/0031): everything else is
 * hidden, and the boxes around the part are left out of the layout.
 */
export function part(root: HTMLElement, selector: string, width = 400): HTMLElement {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`no ${selector} on Home`);
  for (let at = el; at !== root; at = at.parentElement!) {
    const up = at.parentElement!;
    for (const sib of up.children) if (sib !== at) (sib as HTMLElement).style.display = "none";
    up.style.display = "contents";
  }
  return h("div", { style: `padding:24px; max-width:${width}px` }, root);
}

/** Waits until every design row has its thumbnail drawn, or its file failed to read. */
export async function rowsDrawn(root: HTMLElement) {
  await waitFor(() => expect([...root.querySelectorAll(".d-thumb")].every((t) => t.querySelector("svg") || t.classList.contains("empty"))).toBe(true), { timeout: 10_000 });
}
