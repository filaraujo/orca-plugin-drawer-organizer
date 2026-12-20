import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { clearBody } from "./account.js";
import { floating, tapCompartment } from "./editor.js";
import { example } from "./home.js";

/** An open option field takes the arrow keys only while focus is inside it (#536). */
export default { title: "Inspector/Option field", tags: ["play"], beforeEach: () => clearBody } satisfies Meta;

const editor = () => floating(example("Cutlery tray"), ["[data-bars]", "[data-inspector]"], { w: 900, h: 700 });

const options = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
const method = (root: HTMLElement) => within(root).findByRole("button", { name: "Split method" });

/** Opens Split method on a selected compartment; focus goes to the checked option. */
async function openField(root: HTMLElement) {
  await tapCompartment(root);
  await userEvent.click(await method(root));
  await waitFor(() => expect(document.activeElement).toHaveAttribute("aria-checked", "true"));
}

/** Moves focus to `el` with Tab alone, or Shift+Tab with `back`. */
async function tabTo(el: HTMLElement, back = false) {
  for (let i = 0; i < 80 && document.activeElement !== el; i++) await userEvent.tab({ shift: back });
  await expect(document.activeElement).toBe(el);
}

/** Presses both arrows: focus stays where it is, the keys keep their default, and the field stays open. */
async function arrowsIgnored(root: HTMLElement) {
  const at = document.activeElement!;
  for (const key of ["ArrowDown", "ArrowUp"]) {
    // fireEvent returns false when something called preventDefault.
    await expect([key, await fireEvent.keyDown(at, { key })]).toEqual([key, true]);
    await expect(document.activeElement).toBe(at);
  }
  await expect(options(root).length).toBeGreaterThan(1);
}

export const NewerMenu: StoryObj = {
  name: "Arrows in a newer menu",
  render: editor,
  async play({ canvasElement }) {
    await openField(canvasElement);
    await tabTo(await within(canvasElement).findByRole("button", { name: "Cutlery tray" }), true);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(document.querySelector("body > [role=menu]:not([hidden])")).not.toBeNull());
    await arrowsIgnored(canvasElement);
  },
};

export const TextField: StoryObj = {
  name: "Arrows in a text field",
  render: editor,
  async play({ canvasElement }) {
    await openField(canvasElement);
    const input = canvasElement.querySelector<HTMLInputElement>("[data-inspector] input:not([type=checkbox])")!;
    await tabTo(input, true);
    await arrowsIgnored(canvasElement);
  },
};

export const OwnArrows: StoryObj = {
  name: "Arrows in its own options",
  render: editor,
  async play({ canvasElement }) {
    await openField(canvasElement);
    const all = options(canvasElement);
    const start = all.indexOf(document.activeElement as HTMLElement);
    for (let i = 1; i <= all.length; i++) {
      await userEvent.keyboard("{ArrowDown}");
      await expect(document.activeElement).toBe(all[(start + i) % all.length]);
    }
    for (let i = 1; i <= all.length; i++) {
      await userEvent.keyboard("{ArrowUp}");
      await expect(document.activeElement).toBe(all[(start - i + all.length) % all.length]);
    }
    // As after a press on the menu's edge, or on an option in Safari: focus is on the body, the field still open.
    (document.activeElement as HTMLElement).blur();
    await expect(document.activeElement).toBe(document.body);
    await userEvent.keyboard("{ArrowDown}");
    await expect(document.activeElement).toBe(all[0]);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(options(canvasElement)).toEqual([]));
    await expect(document.activeElement).toBe(await method(canvasElement));

    await userEvent.click(await method(canvasElement));
    await waitFor(() => expect(options(canvasElement).length).toBe(all.length));
    await userEvent.click(canvasElement);
    await waitFor(() => expect(options(canvasElement)).toEqual([]));
  },
};
