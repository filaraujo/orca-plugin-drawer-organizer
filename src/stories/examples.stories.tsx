import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { loadDesign } from "../core/index.js";
import { ExampleCard, Examples } from "../app/components/Examples/Examples.js";
import { TEMPLATES } from "../app/templates.js";
import { EXAMPLE_THUMB, summarize } from "../app/thumb.js";

/** Home's "Start from an example": one card per template, its plan, name and size. */
export default { title: "Home/Examples", tags: ["play"] } satisfies Meta;

export const All: StoryObj = {
  name: "All examples",
  render: () => (
    <div style={{ padding: 24, maxWidth: 860 }}>
      <Examples onCreate={() => {}} />
    </div>
  ),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll('button[aria-label^="Start from "]').length).toBeGreaterThan(1);
  },
};

export const Card: StoryObj = {
  name: "One card",
  render: () => {
    const t = TEMPLATES[0];
    return (
      <div style={{ padding: 24, width: 180 }}>
        <ExampleCard name={t.name} text={t.text} summary={summarize(loadDesign(t.text), EXAMPLE_THUMB)} onCreate={() => {}} />
      </div>
    );
  },
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector('button[aria-label^="Start from "] > span:nth-child(2)')?.textContent).toBe("Cutlery tray");
    await expect(canvasElement.querySelector('button[aria-label^="Start from "] > span:nth-child(3)')?.textContent).toBe("380 × 300 × 60");
  },
};
