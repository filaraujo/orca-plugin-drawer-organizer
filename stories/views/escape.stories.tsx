import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createDevices } from "../../src/app/devices.js";
import { newDesign, setNotch, splitCell } from "../../src/core/index.js";
import { NOW, clearBody, fakeAccount } from "./account.js";
import { floating, LeavingEditor, tapCompartment, tapLine } from "./editor.js";
import { bedTooSmall, example, HomeStory, saved, storyHome } from "./home.js";

/** Two things open at once, the second by keyboard (a click would close the first): each Esc closes only the last one opened (#532), a field being edited included (#535). */
export default { title: "Dialogs/Escape", tags: ["play"], beforeEach: () => clearBody } satisfies Meta;

const LEGEND = '[role="dialog"][aria-label="Legend"]';
const OPTIONS = '[role="menu"]:has([role="menuitemradio"])';

const EXPORT = '[role="dialog"][aria-label="Export"]';
const TILES = 'section[aria-label="Compartments"]';

const editor = (design = example("Cutlery tray")) => floating(design, ["[data-bars]", "[data-inspector]", EXPORT, TILES, 'button[aria-label="Legend"]', LEGEND], { w: 900, h: 700 });

/** Moves focus to `el` with Tab alone, or Shift+Tab with `back`, then presses Enter. */
async function openByKeyboard(el: HTMLElement, back = false) {
  for (let i = 0; i < 80 && document.activeElement !== el; i++) await userEvent.tab({ shift: back });
  await expect(document.activeElement).toBe(el);
  await userEvent.keyboard("{Enter}");
}

/** Presses Esc for each of `steps`, which says what is open after it; the page behind, heard as the Editor hears its keys, gets none of them. */
async function escapes(...steps: (() => unknown)[]) {
  let heard = 0;
  const page = (e: KeyboardEvent) => void (e.key === "Escape" && heard++);
  document.addEventListener("keydown", page);
  try {
    for (const then of steps) {
      await userEvent.keyboard("{Escape}");
      await waitFor(then);
    }
    await expect(heard).toBe(0);
  } finally {
    document.removeEventListener("keydown", page);
  }
}

const shown = (root: ParentNode, sel: string) => !!root.querySelector(`${sel}:not([hidden])`);
const nameMenu = () => shown(document, "body > [role=menu]");
const nameButton = (root: HTMLElement) => within(root).findByRole("button", { name: "Cutlery tray" });

async function legendButton(root: HTMLElement) {
  return waitFor(() => {
    const b = root.querySelector<HTMLButtonElement>('button[aria-label="Legend"]:not([hidden])');
    expect(b).not.toBeNull();
    return b!;
  });
}

export const LegendThenMenu: StoryObj = {
  name: "Legend, then the name menu",
  render: () => editor(),
  async play({ canvasElement }) {
    await userEvent.click(await legendButton(canvasElement));
    await openByKeyboard(await nameButton(canvasElement), true);
    await waitFor(() => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([true, true]));
    await escapes(
      () => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([false, true]),
      () => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([false, false]),
    );
  },
};

export const MenuThenLegend: StoryObj = {
  name: "Name menu, then the Legend",
  render: () => editor(),
  async play({ canvasElement }) {
    const legend = await legendButton(canvasElement);
    await userEvent.click(await nameButton(canvasElement));
    await openByKeyboard(legend);
    await waitFor(() => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([true, true]));
    await escapes(
      () => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([true, false]),
      () => expect([nameMenu(), shown(canvasElement, LEGEND)]).toEqual([false, false]),
    );
  },
};

/** The compartment stays selected through both: the Editor's own Esc would clear it. */
export const SelectThenMenu: StoryObj = {
  name: "Split method, then the name menu",
  render: () => editor(),
  async play({ canvasElement }) {
    await tapCompartment(canvasElement);
    await userEvent.click(await within(canvasElement).findByRole("button", { name: "Split method" }));
    await openByKeyboard(await nameButton(canvasElement), true);
    await waitFor(() => expect([nameMenu(), shown(canvasElement, OPTIONS)]).toEqual([true, true]));
    await escapes(
      () => expect([nameMenu(), shown(canvasElement, OPTIONS)]).toEqual([false, true]),
      () => expect([nameMenu(), shown(canvasElement, OPTIONS)]).toEqual([false, false]),
    );
    const method = within(canvasElement).getByRole("button", { name: "Split method" });
    await expect(document.activeElement).toBe(method);
  },
};

const scrim = () => shown(document, "[data-scrim]");

export const MenuThenSignIn: StoryObj = {
  name: "A design's menu, then Sign in",
  render: () => <HomeStory home={storyHome({ designs: [saved("Cutlery tray", example("Cutlery tray"))], account: fakeAccount({ account: null }).state })} />,
  async play({ canvasElement }) {
    await userEvent.click(await within(canvasElement).findByRole("button", { name: /^More/ }));
    await openByKeyboard(within(canvasElement).getByRole("button", { name: "Sign in" }), true);
    await waitFor(() => expect([scrim(), nameMenu()]).toEqual([true, true]));
    await escapes(
      () => expect([scrim(), nameMenu()]).toEqual([false, true]),
      () => expect([scrim(), nameMenu()]).toEqual([false, false]),
    );
  },
};

/** Settings' devices, where "Sign out everywhere else" asks first, then takes `ending`. */
function devicesHome(ending: () => Promise<number>) {
  const session = { kind: "browser" as const, createdAt: NOW, lastUsedAt: NOW };
  const devices = createDevices({
    client: {
      sessions: async () => [
        { ...session, id: "here", label: "Chrome on macOS", current: true },
        { ...session, id: "there", label: "Chrome on Windows", current: false },
      ],
      endSession: async () => {},
      endOtherSessions: ending,
    },
    toast() {},
    sessionGone() {},
    now: () => NOW,
  });
  const home = storyHome({ account: fakeAccount().state, devices });
  return <HomeStory home={home} then={() => home.openDevices()} />;
}

/** While it is busy the dialog can't be closed, and Esc doesn't go on to the menu behind it. */
export const MenuThenBusyConfirm: StoryObj = {
  name: "The account menu, then a busy confirm dialog",
  render: () => devicesHome(() => new Promise(() => {})),
  async play({ canvasElement }) {
    const ask = await within(canvasElement).findByRole("button", { name: "Sign out everywhere else" });
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Account:/ }));
    await openByKeyboard(ask);
    const action = await waitFor(() => {
      const all = document.querySelectorAll<HTMLElement>("[data-scrim] button");
      expect(all.length).toBe(2);
      return [...all].find((b) => b.textContent !== "Cancel")!;
    });
    await openByKeyboard(action);
    await waitFor(() => expect(document.querySelector("[data-scrim]")?.textContent).toContain("Signing out…"));
    await escapes(() => expect([scrim(), nameMenu()]).toEqual([true, true]));
  },
};

export const MenuThenConfirm: StoryObj = {
  name: "The account menu, then a confirm dialog",
  render: () => devicesHome(async () => 1),
  async play({ canvasElement }) {
    const ask = await within(canvasElement).findByRole("button", { name: "Sign out everywhere else" });
    await userEvent.click(within(canvasElement).getByRole("button", { name: /^Account:/ }));
    await openByKeyboard(ask);
    await waitFor(() => expect([scrim(), nameMenu()]).toEqual([true, true]));
    await escapes(
      () => expect([scrim(), nameMenu()]).toEqual([false, true]),
      () => expect([scrim(), nameMenu()]).toEqual([false, false]),
    );
  },
};

const legend = (root: HTMLElement) => shown(root, LEGEND);
const exporting = (root: HTMLElement) => shown(root, EXPORT);
const tile = (root: HTMLElement) => shown(root, `${TILES} [role="dialog"]`);
const exportButton = (root: HTMLElement) => within(root).getByRole("button", { name: "Export" });
const tileA = (root: HTMLElement) => within(root.querySelector<HTMLElement>(TILES)!).findByRole("button", { name: "A" });

export const LegendThenExport: StoryObj = {
  name: "Legend, then Export",
  render: () => editor(),
  async play({ canvasElement: root }) {
    await userEvent.click(await legendButton(root));
    await openByKeyboard(exportButton(root), true);
    await waitFor(() => expect([exporting(root), legend(root)]).toEqual([true, true]));
    await escapes(
      () => expect([exporting(root), legend(root)]).toEqual([false, true]),
      () => expect([exporting(root), legend(root)]).toEqual([false, false]),
    );
  },
};

export const LegendThenTile: StoryObj = {
  name: "Legend, then a tile's details",
  render: () => editor(),
  async play({ canvasElement: root }) {
    await userEvent.click(await legendButton(root));
    await openByKeyboard(await tileA(root), true);
    await waitFor(() => expect([tile(root), legend(root)]).toEqual([true, true]));
    await escapes(
      () => expect([tile(root), legend(root)]).toEqual([false, true]),
      () => expect([tile(root), legend(root)]).toEqual([false, false]),
    );
  },
};

/** With no menu or Legend open: the tile's details, then Export, then the selection, an Esc each. */
export const EditorOrder: StoryObj = {
  name: "Export and a compartment's tile, then the selection",
  render: () => editor(bedTooSmall()),
  async play({ canvasElement: root }) {
    await userEvent.click(exportButton(root));
    await tapCompartment(root);
    const selected = () => !!root.querySelector('[data-panel] input[aria-label="Parts"]');
    await waitFor(() => expect([tile(root), exporting(root), selected()]).toEqual([true, true, true]));
    for (const left of [[false, true, true], [false, false, true], [false, false, false]]) {
      await userEvent.keyboard("{Escape}");
      await waitFor(() => expect([tile(root), exporting(root), selected()]).toEqual(left));
    }
  },
};

export const LegendThenRename: StoryObj = {
  name: "Legend, then renaming the design",
  render: () => editor(),
  async play({ canvasElement: root }) {
    await userEvent.click(await legendButton(root));
    await openByKeyboard(await nameButton(root), true);
    const rename = await waitFor(() => within(document.body).getByRole("menuitem", { name: "Rename" }));
    await openByKeyboard(rename, true);
    const field = () => root.querySelector<HTMLInputElement>('input[aria-label="Design name"]');
    await waitFor(() => expect(document.activeElement).toBe(field()));
    await userEvent.keyboard("Typed");
    await escapes(
      () => expect([!!field(), legend(root)]).toEqual([false, true]),
      () => expect(legend(root)).toBe(false),
    );
    await expect(await nameButton(root)).toBeVisible();
  },
};

/** One notched wall between two compartments: a Width to type for each, and the notch's own. */
function notched() {
  const d = newDesign("Notched wall", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = setNotch(d.layout, "d1", {});
  return d;
}

const panelField = (root: HTMLElement, label: string) => root.querySelector<HTMLInputElement>(`[data-panel] input[aria-label="${label}"]`)!;

/** Tabs to the field `label` and types 77 over it; returns what it held. */
async function typeOver(root: HTMLElement, label: string) {
  const field = () => panelField(root, label);
  for (let i = 0; i < 80 && document.activeElement !== field(); i++) await userEvent.tab({ shift: true });
  await expect(document.activeElement).toBe(field());
  const was = field().value;
  await userEvent.clear(field());
  await userEvent.keyboard("77");
  return was;
}

/** Types in the field `label`, and expects Esc to put it back first, then close the Legend; the selection stays. */
async function editThenEscape(root: HTMLElement, label: string) {
  const field = () => panelField(root, label);
  const open = () => legend(root);
  const was = await typeOver(root, label);
  await expect([field().value, open()]).toEqual(["77", true]);
  await escapes(
    () => expect([field()?.value, open()]).toEqual([was, true]),
    () => expect([field()?.value, open()]).toEqual([was, false]),
  );
}

export const LegendThenSize: StoryObj = {
  name: "Legend, then typing a size",
  render: () => editor(notched()),
  async play({ canvasElement: root }) {
    await tapCompartment(root);
    await userEvent.click(await legendButton(root));
    await editThenEscape(root, "Width");
  },
};

export const LegendThenNotch: StoryObj = {
  name: "Legend, then typing a notch width",
  render: () => editor(notched()),
  async play({ canvasElement: root }) {
    await tapLine(root);
    await userEvent.click(await legendButton(root));
    await editThenEscape(root, "Notch width");
  },
};

export const ExportThenSize: StoryObj = {
  name: "Export, then typing a size",
  render: () => editor(notched()),
  async play({ canvasElement: root }) {
    await tapCompartment(root);
    await userEvent.click(exportButton(root));
    const was = await typeOver(root, "Width");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect([panelField(root, "Width")?.value, exporting(root)]).toEqual([was, true]));
    panelField(root, "Width").blur();
    await escapes(() => expect([!!panelField(root, "Width"), exporting(root)]).toEqual([true, false]));
  },
};

/** Position has no Esc of its own: what is typed in it and Export both stay. */
export const ExportThenPosition: StoryObj = {
  name: "Export, then typing a position",
  render: () => editor(notched()),
  async play({ canvasElement: root }) {
    await tapLine(root);
    await userEvent.click(exportButton(root));
    await typeOver(root, "Position from the left");
    await userEvent.keyboard("{Escape}");
    await expect([panelField(root, "Position from the left")?.value, exporting(root)]).toEqual(["77", true]);
  },
};

/** Leaves the Editor with `open` still open: Esc reaches the page shown instead, and closes `open` again once back. */
async function leaveThenEscape(root: HTMLElement, leave: () => Promise<unknown>, open: () => boolean) {
  await waitFor(() => expect(open()).toBe(true));
  await leave();
  const back = await within(root).findByRole("button", { name: "Back to the Editor" });
  let heard = 0;
  const page = (e: KeyboardEvent) => void (e.key === "Escape" && heard++);
  document.addEventListener("keydown", page);
  try {
    await userEvent.keyboard("{Escape}");
    await expect(heard).toBe(1);
  } finally {
    document.removeEventListener("keydown", page);
  }
  back.focus();
  await waitFor(() => expect(open()).toBe(true));
  await escapes(() => expect(open()).toBe(false));
}

export const LegendThenHome: StoryObj = {
  name: "Legend, then Home",
  render: () => <LeavingEditor design={example("Cutlery tray")} />,
  async play({ canvasElement: root }) {
    await userEvent.click(await legendButton(root));
    await leaveThenEscape(root, () => openByKeyboard(within(root).getByRole("button", { name: "Designs" }), true), () => legend(root));
  },
};

export const SelectThenGuide: StoryObj = {
  name: "Split method, then the Guide by F1",
  render: () => <LeavingEditor design={example("Cutlery tray")} />,
  async play({ canvasElement: root }) {
    await tapCompartment(root);
    await userEvent.click(await within(root).findByRole("button", { name: "Split method" }));
    await leaveThenEscape(root, () => userEvent.keyboard("{F1}"), () => shown(root, OPTIONS));
  },
};

export const TileThenGuide: StoryObj = {
  name: "A tile's details, then the Guide by F1",
  render: () => <LeavingEditor design={example("Cutlery tray")} />,
  async play({ canvasElement: root }) {
    await userEvent.click(await tileA(root));
    await leaveThenEscape(root, () => userEvent.keyboard("{F1}"), () => tile(root));
  },
};

const account = () => within(document.body).getByRole("button", { name: /^Account:/ });
const accountMenu = () => account().getAttribute("aria-expanded") === "true";
const homeWithProjects = () => {
  const state = fakeAccount({ projects: [{ id: "garage", name: "Garage" }] }).state;
  return <HomeStory home={storyHome({ designs: [saved("Cutlery tray", example("Cutlery tray"))], account: state })} />;
};

/** The account menu opened, then the field `label` reached by keyboard: Esc cancels the field and the menu stays. */
async function menuThenField(root: HTMLElement, label: string, reach: () => Promise<unknown>) {
  await waitFor(() => account());
  await userEvent.click(account());
  await waitFor(() => expect(accountMenu()).toBe(true));
  await reach();
  const field = () => root.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  await waitFor(() => {
    expect(field()).not.toBeNull();
    expect(document.activeElement).toBe(field());
  });
  await userEvent.keyboard("Typed");
  await escapes(
    () => expect([!!field(), accountMenu()]).toEqual([false, true]),
    () => expect(accountMenu()).toBe(false),
  );
  await expect(within(root).queryByText("Typed")).toBeNull();
}

export const MenuThenProjectName: StoryObj = {
  name: "The account menu, then naming a project",
  render: homeWithProjects,
  async play({ canvasElement: root }) {
    await menuThenField(root, "New project name", async () => openByKeyboard(await within(root).findByRole("button", { name: "New project" })));
  },
};

export const MenuThenDesignName: StoryObj = {
  name: "The account menu, then renaming a design",
  render: homeWithProjects,
  async play({ canvasElement: root }) {
    await menuThenField(root, "Design name", async () => {
      await openByKeyboard(await within(root).findByRole("button", { name: /^More actions for/ }));
      await openByKeyboard(await waitFor(() => within(document.body).getByRole("menuitem", { name: "Rename" })), true);
    });
  },
};
