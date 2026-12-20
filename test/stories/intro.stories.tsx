import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { example, HomeStory, saved, storyHome } from "./home.js";

/** Home's introduction, for a visitor to the site with no designs yet. */
export default { title: "Home/Intro", tags: ["play"] } satisfies Meta;

export const FirstVisit: StoryObj = {
  name: "First visit",
  render: () => <HomeStory home={storyHome({ intro: true })} />,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll("h1").length).toBe(1);
    await expect(canvasElement.querySelector(".intro a")?.textContent).toBe("See how it works");
  },
};

export const WithDesigns: StoryObj = {
  name: "Has designs · no intro",
  render: () => <HomeStory home={storyHome({ intro: true, designs: [saved("Kitchen", example("Cutlery tray"))] })} />,
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".intro")).toBeNull();
  },
};
