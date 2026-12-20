import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { loadDesign } from "../../src/core/index.js";
import { ExampleCard, Examples } from "../../src/app/components/Examples/Examples.js";
import { TEMPLATES } from "../../src/app/templates.js";
import { EXAMPLE_THUMB, summarize } from "../../src/app/thumb.js";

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
    await expect(within(canvasElement).getAllByRole("button", { name: /^Start from / }).length).toBeGreaterThan(1);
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
    const card = within(canvasElement).getByRole("button", { name: "Start from Cutlery tray" });
    await expect(within(card).getByText("Cutlery tray")).toBeVisible();
    await expect(within(card).getByText("380 × 300 × 60")).toBeVisible();
  },
};
