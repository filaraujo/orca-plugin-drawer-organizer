import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { clearBody, fakeAccount } from "./account.js";
import { example, mountHome, rowsDrawn, saved } from "./home.js";

/** Home as a whole page: the header and tabs, and the Designs, Settings or Guide view under them. */
export default {
  title: "Home/Page",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const designs = () => [saved("Cutlery tray", example("Cutlery tray"), 0.2), saved("Desk stationery", example("Desk stationery"), 30)];
const tab = (root: HTMLElement, label: string) => [...root.querySelectorAll<HTMLButtonElement>("nav .tab")].find((b) => b.textContent === label)!;

export const Designs: StoryObj = {
  name: "Designs · signed in",
  render: () => mountHome({ designs: designs(), account: fakeAccount().state }).root,
  play: ({ canvasElement }) => rowsDrawn(canvasElement),
};

export const FirstVisit: StoryObj = {
  name: "Designs · first visit, no account",
  render: () => mountHome().root,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".nodesigns")).not.toBeNull();
    await expect(canvasElement.querySelector(".acct")).toBeNull();
  },
};

export const NoHost: StoryObj = {
  name: "Designs · no host to open files",
  render: () => mountHome({ designs: designs(), host: false }).root,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector<HTMLButtonElement>("button.open")?.disabled).toBe(true);
  },
};

export const Settings: StoryObj = {
  name: "Settings",
  render: () => mountHome({ designs: designs() }).root,
  async play({ canvasElement }) {
    await userEvent.click(tab(canvasElement, "Settings"));
    await waitFor(() => expect(canvasElement.querySelector(".settings .h2")?.textContent).toBe("Settings"));
  },
};

export const Guide: StoryObj = {
  name: "Guide",
  render: () => mountHome().root,
  async play({ canvasElement }) {
    await userEvent.click(tab(canvasElement, "Guide"));
    await waitFor(() => expect(tab(canvasElement, "Guide").getAttribute("aria-current")).toBe("true"));
  },
};
