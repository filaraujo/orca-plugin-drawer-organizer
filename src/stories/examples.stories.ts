import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { h } from "../app/dom.js";
import { mountHome, part } from "./home.js";

/** Home's "Start from an example": one card per template, its plan, name and size. */
export default { title: "Home/Examples", tags: ["play"] } satisfies Meta;

export const All: StoryObj = {
  name: "All examples",
  render: () => part(mountHome().root, ".home-right > section:first-child", 860),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll(".ex-card").length).toBeGreaterThan(1);
  },
};

export const Card: StoryObj = {
  name: "One card",
  render: () => {
    const cardEl = mountHome().root.querySelector<HTMLElement>(".ex-card")!;
    return h("div", { style: "padding:24px; width:180px" }, cardEl);
  },
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".ex-name")?.textContent).toBe("Cutlery tray");
    await expect(canvasElement.querySelector(".ex-size")?.textContent).toBe("380 × 300 × 60");
  },
};
