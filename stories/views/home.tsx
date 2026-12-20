import { DEFAULTS, loadDesign, type Design, type UserDefaults } from "../../src/core/index.js";
import type { AccountState } from "../../src/app/accountstate.js";
import { HomeScreen } from "../../src/app/components/Home/Home.js";
import { AppContext, HomeContext } from "../../src/app/contexts.js";
import { createHome, type SavedDesign } from "../../src/app/home.js";
import { createRouter } from "../../src/app/router.js";
import { Mounted } from "./mount.js";
import type { Devices } from "../../src/app/devices.js";
import { TEMPLATES } from "../../src/app/templates.js";
import { expect, waitFor, within } from "storybook/test";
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
 * Home as the app makes it, with designs from a fake store instead of the host, and its router
 * in memory: the tabs switch views in place. `account` adds the header slot and the marks; `onOpen` hears a design opened.
 */
export function storyHome(opts: { designs?: Saved[]; account?: AccountState; devices?: Devices; host?: boolean; intro?: boolean; defaults?: Partial<UserDefaults>; onOpen?: (id: string) => void } = {}) {
  const list = opts.designs ?? [];
  const home = createHome({
    host: opts.host ?? true,
    intro: opts.intro ?? false,
    list: async () => list.map(({ id, name, modified }) => ({ id, name, modified })),
    initial: list.map(({ id, name, modified }) => ({ id, name, modified })),
    saveDefaults() {},
    create() {},
    open: (id) => opts.onOpen?.(id),
    openFile() {},
    read: async (id) => {
      const d = list.find((x) => x.id === id)?.design;
      if (!d) throw new Error("can't read");
      return structuredClone(d);
    },
    rename: async () => {},
    duplicate: async () => {},
    remove: async () => {},
    router: createRouter(false),
    toast() {},
    account: opts.account && { state: opts.account, ui: accountDeps(opts.account), devices: opts.devices },
  });
  if (opts.defaults) home.defaultsLoaded({ ...structuredClone(DEFAULTS), ...opts.defaults } as UserDefaults);
  return home;
}

/** Home on the page; `then` runs on its box once drawn, before the play. */
export function HomeStory({ home, then }: { home: ReturnType<typeof storyHome>; then?: (root: HTMLElement) => void }) {
  return (
    <Mounted then={then}>
      <AppContext value={{ router: home.router, toast: home.deps.toast }}>
        <HomeContext value={home}>
          <HomeScreen />
        </HomeContext>
      </AppContext>
    </Mounted>
  );
}

/**
 * One part (`selector`) of Home (the real element, still live), on the page's background. Home stays
 * drawn around it, as React handles events at its root (docs/adr/0031): everything else is hidden,
 * and the boxes around the part are left out of the layout. `then` runs after, on Home's box;
 * `pick` is the project a play picks (`data-pick`).
 */
export function HomePart({
  home,
  selector,
  width = 400,
  then,
  pick,
}: {
  home: ReturnType<typeof storyHome>;
  selector: string;
  width?: number;
  then?: (root: HTMLElement) => void;
  pick?: string;
}) {
  return (
    <div style={{ padding: 24, maxWidth: width }} data-pick={pick}>
      <HomeStory
        home={home}
        then={(root) => {
          hideAround(root, selector);
          then?.(root);
        }}
      />
    </div>
  );
}

function hideAround(root: HTMLElement, selector: string) {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`no ${selector} on Home`);
  for (let at = el; at !== root; at = at.parentElement!) {
    const up = at.parentElement!;
    for (const sib of up.children) if (sib !== at) (sib as HTMLElement).style.display = "none";
    up.style.display = "contents";
  }
}

/** The rows of "Your designs", in order. */
export const designRows = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>("[data-design]")];
/** A row's ⋯ button. */
export const moreOf = (row: HTMLElement) => within(row).getByRole("button", { name: /^More actions for / });
/** The name a row shows: the text of the element titled with the design its ⋯ button acts on. */
export const rowName = (row: HTMLElement) => within(row).getByTitle(moreOf(row).getAttribute("aria-label")!.replace("More actions for ", "")).textContent;

/** Waits until every design row has its thumbnail drawn, or its file failed to read. */
export async function rowsDrawn(root: HTMLElement) {
  await waitFor(() => expect(designRows(root).every((r) => r.querySelector('[aria-label^="Open "] svg') || within(r).queryByText("Can't read this file"))).toBe(true), { timeout: 10_000 });
}
