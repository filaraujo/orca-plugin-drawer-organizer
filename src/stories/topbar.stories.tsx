import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { editorCleanup, floating, tapCompartment } from "./editor.js";
import type { Design } from "../core/index.js";
import { example } from "./home.js";

/** The bars floating at the top of the plan: back, the design's name and save state; guide, undo, redo, Export. */
export default { title: "Editor/Top bar", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

const bars = (design: Design) => floating(design, ["[data-ed-bars]"], { w: 900, h: 72 });
/** The top bar's Export button, found by its text. */
const exportButton = (root: HTMLElement) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "Export");
const undo = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!;

export const Fresh: StoryObj = {
  name: "Just opened",
  render: () => bars(example("Cutlery tray")),
  async play({ canvasElement }) {
    await expect(undo(canvasElement).disabled).toBe(true);
    await expect(exportButton(canvasElement)).toBeDefined();
  },
};

export const AfterEdit: StoryObj = {
  name: "After an edit · undo on",
  render: () => bars(example("Cutlery tray")),
  async play({ canvasElement }) {
    await tapCompartment(canvasElement);
    const split = await waitFor(() => {
      const b = [...document.querySelectorAll<HTMLButtonElement>(".insp-panel button")].find((x) => x.textContent === "Split");
      expect(b).toBeDefined();
      return b!;
    });
    split.click();
    await waitFor(() => expect(undo(canvasElement).disabled).toBe(false));
  },
};

export const NameMenu: StoryObj = {
  name: "Name menu open",
  render: () => bars(example("Cutlery tray")),
  async play({ canvasElement }) {
    const name = await waitFor(() => canvasElement.querySelector<HTMLElement>('button[aria-haspopup="menu"][title="Cutlery tray"]')!);
    await userEvent.click(name);
    await waitFor(() => expect(document.querySelector("[role=menu]")).not.toBeNull());
  },
};
