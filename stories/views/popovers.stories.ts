import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { editorCleanup, floating } from "./editor.js";
import { bedTooSmall, example } from "./home.js";

/** The editor's popovers over the plan: Export from the top bar, the Legend from its corner button. */
export default { title: "Dialogs/Editor popovers", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

/** The Export popover: a dialog by its label (its classes are styling). */
const EXPORT = '[role="dialog"][aria-label="Export"]';

const exportOf = (design = example("Cutlery tray")) => () => floating(design, ["[data-bars]", EXPORT]);
const legendOf = (design = example("Cutlery tray")) => () => floating(design, ['button[aria-label="Legend"]', '[role="dialog"][aria-label="Legend"]'], { w: 420, h: 300 });

async function openExport(root: HTMLElement) {
  await userEvent.click(within(root).getByRole("button", { name: "Export" }));
  return waitFor(() => {
    const pop = root.querySelector<HTMLElement>(`${EXPORT}:not([hidden])`);
    expect(pop).not.toBeNull();
    return pop!;
  });
}

export const Export: StoryObj = {
  name: "Export · all tiles",
  render: exportOf(),
  async play({ canvasElement }) {
    const pop = await openExport(canvasElement);
    await expect(pop.textContent).toContain("Export all tiles");
  },
};

export const ExportNone: StoryObj = {
  name: "Export · none picked",
  render: exportOf(),
  async play({ canvasElement }) {
    const pop = await openExport(canvasElement);
    const none = [...pop.querySelectorAll<HTMLElement>("button, a")].find((b) => b.textContent === "None")!;
    await userEvent.click(none);
    await waitFor(() => expect(canvasElement.querySelector(EXPORT)?.textContent).not.toContain("Export 5 files"));
  },
};

export const ExportProblems: StoryObj = {
  name: "Export · with problems",
  render: exportOf(bedTooSmall()),
  play: async ({ canvasElement }) => void (await openExport(canvasElement)),
};

async function openLegend(root: HTMLElement) {
  const b = await waitFor(() => {
    const el = root.querySelector<HTMLButtonElement>('button[aria-label="Legend"]:not([hidden])');
    expect(el).not.toBeNull();
    return el!;
  });
  await userEvent.click(b);
}

export const Legend: StoryObj = {
  name: "Legend",
  render: legendOf(),
  async play({ canvasElement }) {
    await openLegend(canvasElement);
    await waitFor(() => expect(canvasElement.querySelectorAll('[role="dialog"][aria-label="Legend"]:not([hidden]) [data-mark]').length).toBeGreaterThan(0));
  },
};

export const LegendForced: StoryObj = {
  name: "Legend · forced seams",
  render: legendOf(bedTooSmall()),
  async play({ canvasElement }) {
    await openLegend(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector('[role="dialog"][aria-label="Legend"] [data-mark="forced"]')).not.toBeNull());
  },
};
