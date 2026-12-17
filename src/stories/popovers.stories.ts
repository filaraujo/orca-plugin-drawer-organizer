import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { editorCleanup, floating, offstageEditor } from "./editor.js";
import { bedTooSmall, example } from "./home.js";

/** The editor's popovers over the plan: Export from the top bar, the Legend from its corner button. */
export default { title: "Dialogs/Editor popovers", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

const exportOf = (design = example("Cutlery tray")) => () => floating(offstageEditor(design), [".fpanel.right", ".popover.export"]);
const legendOf = (design = example("Cutlery tray")) => () => floating(offstageEditor(design), [".lv-legend", ".lv-pop"], { w: 420, h: 300 });

async function openExport(root: HTMLElement) {
  await userEvent.click(root.querySelector<HTMLButtonElement>(".fexport")!);
  return waitFor(() => {
    const pop = root.querySelector<HTMLElement>(".popover.export:not([hidden])");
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
    await waitFor(() => expect(canvasElement.querySelector(".popover.export")?.textContent).not.toContain("Export 5 files"));
  },
};

export const ExportProblems: StoryObj = {
  name: "Export · with problems",
  render: exportOf(bedTooSmall()),
  play: async ({ canvasElement }) => void (await openExport(canvasElement)),
};

export const Legend: StoryObj = {
  name: "Legend",
  render: legendOf(),
  async play({ canvasElement }) {
    const b = await waitFor(() => {
      const el = canvasElement.querySelector<HTMLButtonElement>(".lv-legend:not([hidden])");
      expect(el).not.toBeNull();
      return el!;
    });
    await userEvent.click(b);
    await waitFor(() => expect(canvasElement.querySelectorAll(".lv-pop:not([hidden]) .lg-row").length).toBeGreaterThan(0));
  },
};

export const LegendForced: StoryObj = {
  name: "Legend · forced seams",
  render: legendOf(bedTooSmall()),
  async play({ canvasElement }) {
    await userEvent.click(await waitFor(() => canvasElement.querySelector<HTMLButtonElement>(".lv-legend:not([hidden])")!));
    await waitFor(() => expect(canvasElement.querySelector('.lv-pop [data-mark="forced"]')).not.toBeNull());
  },
};
