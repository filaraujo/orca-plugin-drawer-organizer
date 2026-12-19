import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent } from "storybook/test";
import { fakeAccount } from "./account.js";
import { HomePart, storyHome } from "./home.js";

/** Home's New design card: name, the drawer's inside size, the printer bed, Create. */
export default { title: "Home/New design card", tags: ["play"] } satisfies Meta;

const card = (opts?: Parameters<typeof storyHome>[0]) => () => <HomePart home={storyHome(opts)} selector='section[aria-label="New design"]' />;
const field = (root: HTMLElement, label: string) => root.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const create = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('section[aria-label="New design"] > button')!;

/** Types `values` into the fields named by their labels, replacing what's there. */
async function fill(root: HTMLElement, values: Record<string, string>) {
  for (const [label, v] of Object.entries(values)) {
    await userEvent.clear(field(root, label));
    await userEvent.type(field(root, label), v);
  }
}

export const Empty: StoryObj = {
  name: "Empty",
  render: card(),
  async play({ canvasElement }) {
    await expect(field(canvasElement, "Name").placeholder).toBe("New design");
    await expect(field(canvasElement, "Bed width").value, "the bed comes from Settings").toBe("256");
    await expect(create(canvasElement).disabled).toBe(true);
  },
};

export const Filled: StoryObj = {
  name: "Filled · tile estimate",
  render: card(),
  async play({ canvasElement }) {
    await fill(canvasElement, { Name: "Sink drawer", "Drawer width": "645", "Drawer depth": "504", "Drawer height": "72" });
    await expect(create(canvasElement).disabled).toBe(false);
    await expect(canvasElement.querySelector('section[aria-label="New design"] > button > span:last-child')?.textContent).toMatch(/^≈ \d+ tiles$/);
  },
};

export const TooSmall: StoryObj = {
  name: "Drawer too small",
  render: card(),
  async play({ canvasElement }) {
    await fill(canvasElement, { "Drawer width": "30", "Drawer depth": "300", "Drawer height": "5" });
    await expect(canvasElement.querySelector("[data-error]:not([hidden])")?.textContent).toBe("Width and depth must be at least 40 mm. Height must be at least 10 mm.");
    await expect(create(canvasElement).disabled).toBe(true);
  },
};

export const BedTooSmall: StoryObj = {
  name: "Bed too small",
  render: card(),
  async play({ canvasElement }) {
    await fill(canvasElement, { "Drawer width": "300", "Drawer depth": "300", "Drawer height": "60", "Bed width": "40" });
    await expect([...canvasElement.querySelectorAll("[data-error]:not([hidden])")].map((e) => e.textContent)).toEqual(["Bed must be at least 50 × 50 mm."]);
  },
};

/** Signed in, whatever the account holds, nothing under Create: there's no cap on designs (#398). */
export const SignedIn: StoryObj = {
  name: "Signed in · no note under Create",
  render: card({ account: fakeAccount({ count: 500 }).state }),
  async play({ canvasElement }) {
    await expect(create(canvasElement).nextElementSibling).toBeNull();
  },
};
