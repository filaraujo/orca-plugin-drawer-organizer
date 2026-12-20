import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createDevices } from "../../src/app/devices.js";
import { NOW, clearBody, fakeAccount } from "./account.js";
import { floating, tapCompartment } from "./editor.js";
import { example, HomeStory, saved, storyHome } from "./home.js";

/** Two things open at once, the second by keyboard (a click would close the first): each Esc closes only the last one opened (#532). */
export default { title: "Dialogs/Escape", tags: ["play"], beforeEach: () => clearBody } satisfies Meta;

const LEGEND = '[role="dialog"][aria-label="Legend"]';
const OPTIONS = '[role="menu"]:has([role="menuitemradio"])';

const editor = () => floating(example("Cutlery tray"), ["[data-bars]", "[data-inspector]", 'button[aria-label="Legend"]', LEGEND], { w: 900, h: 700 });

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
  render: editor,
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
  render: editor,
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
  render: editor,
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

export const MenuThenConfirm: StoryObj = {
  name: "The account menu, then a confirm dialog",
  render: () => {
    const session = { kind: "browser" as const, createdAt: NOW, lastUsedAt: NOW };
    const devices = createDevices({
      client: {
        sessions: async () => [
          { ...session, id: "here", label: "Chrome on macOS", current: true },
          { ...session, id: "there", label: "Chrome on Windows", current: false },
        ],
        endSession: async () => {},
        endOtherSessions: async () => 1,
      },
      toast() {},
      sessionGone() {},
      now: () => NOW,
    });
    const home = storyHome({ account: fakeAccount().state, devices });
    return <HomeStory home={home} then={() => home.openDevices()} />;
  },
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
