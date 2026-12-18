import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { example, mountHome, saved } from "./home.js";

/** Home's introduction, for a visitor to the site with no designs yet. */
export default { title: "Home/Intro", tags: ["play"] } satisfies Meta;

export const FirstVisit: StoryObj = {
  name: "First visit",
  render: () => mountHome({ intro: true }).root,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll("h1").length).toBe(1);
    await expect(canvasElement.querySelector(".intro a")?.textContent).toBe("See how it works");
  },
};

export const WithDesigns: StoryObj = {
  name: "Has designs · no intro",
  render: () => mountHome({ intro: true, designs: [saved("Kitchen", example("Cutlery tray"))] }).root,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".intro")).toBeNull();
  },
};
