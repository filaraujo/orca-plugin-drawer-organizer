import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { editorCleanup, floating, offstageEditor, tapCompartment } from "./editor.js";
import { example } from "./home.js";

/** The bars floating at the top of the plan: back, the design's name and save state; guide, undo, redo, Export. */
export default { title: "Editor/Top bar", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

const bars = (root: HTMLElement) => floating(root, [".fpanel.left", ".fpanel.right"], { w: 900, h: 72 });
const undo = (root: HTMLElement) => root.querySelector<HTMLButtonElement>('button[aria-label="Undo"]')!;

export const Fresh: StoryObj = {
  name: "Just opened",
  render: () => bars(offstageEditor(example("Cutlery tray"))),
  async play({ canvasElement }) {
    await expect(undo(canvasElement).disabled).toBe(true);
    await expect(canvasElement.querySelector(".fexport")?.textContent).toBe("Export");
  },
};

export const AfterEdit: StoryObj = {
  name: "After an edit · undo on",
  render: () => {
    const root = offstageEditor(example("Cutlery tray"));
    return bars(root);
  },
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
  render: () => bars(offstageEditor(example("Cutlery tray"))),
  async play({ canvasElement }) {
    const name = await waitFor(() => canvasElement.querySelector<HTMLElement>(".name-slot button")!);
    await userEvent.click(name);
    await waitFor(() => expect(document.querySelector(".menu")).not.toBeNull());
  },
};
