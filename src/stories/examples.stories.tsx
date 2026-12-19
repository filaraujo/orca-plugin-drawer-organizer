import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { loadDesign } from "../core/index.js";
import { ExampleCard, Examples } from "../app/components/Examples/Examples.js";
import { TEMPLATES } from "../app/templates.js";
import { EXAMPLE_THUMB, summarize } from "../app/thumb.js";
import { mount } from "./mount.js";

/** Home's "Start from an example": one card per template, its plan, name and size. */
export default { title: "Home/Examples", tags: ["play"] } satisfies Meta;

export const All: StoryObj = {
  name: "All examples",
  render: () => mount(<Examples onCreate={() => {}} />, "padding:24px; max-width:860px"),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll(".ex-card").length).toBeGreaterThan(1);
  },
};

export const Card: StoryObj = {
  name: "One card",
  render: () => {
    const t = TEMPLATES[0];
    return mount(<ExampleCard name={t.name} text={t.text} summary={summarize(loadDesign(t.text), EXAMPLE_THUMB)} onCreate={() => {}} />, "padding:24px; width:180px");
  },
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".ex-name")?.textContent).toBe("Cutlery tray");
    await expect(canvasElement.querySelector(".ex-size")?.textContent).toBe("380 × 300 × 60");
  },
};
