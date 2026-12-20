import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Design } from "../../src/core/index.js";
import { editorCleanup, editorPart, tapCompartment } from "./editor.js";
import { bedTooSmall, example } from "./home.js";

/** The tiles bar under the plan: a tile per printed piece, problems in red, details behind a click. */
export default { title: "Editor/Tiles bar", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

/** The bar alone at the plan's width; room above it for a tile's details, which open upward. */
function bar(design: Design) {
  return () => editorPart(design, "section.tilesbar", "860px", false, { paddingTop: 200 });
}
const items = (root: HTMLElement, sel: string) =>
  waitFor(() => {
    const all = root.querySelectorAll<HTMLElement>(sel);
    expect(all.length).toBeGreaterThan(0);
    return all;
  });

export const Tiles: StoryObj = {
  name: "Tiles",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await expect([...(await items(canvasElement, ".titem .ti-id"))].map((e) => e.textContent)).toEqual(["A", "B", "C", "D"]);
  },
};

export const Many: StoryObj = {
  name: "Many tiles",
  render: bar(example("Bits and drivers")),
  play: async ({ canvasElement }) => void (await items(canvasElement, ".titem")),
};

export const Problems: StoryObj = {
  name: "Problems",
  render: bar(bedTooSmall()),
  play: async ({ canvasElement }) => void (await items(canvasElement, ".titem.problem")),
};

export const Details: StoryObj = {
  name: "A tile's details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    const [first] = await items(canvasElement, ".titem .ti-main");
    await userEvent.click(first);
    await waitFor(() => expect(canvasElement.querySelector(".tpop")).not.toBeNull());
  },
};

export const ProblemDetails: StoryObj = {
  name: "A problem and its fix",
  render: bar(bedTooSmall()),
  async play({ canvasElement }) {
    const [first] = await items(canvasElement, ".titem.problem .ti-main");
    await userEvent.click(first);
    await waitFor(() => expect(canvasElement.querySelector(".tpop .btn.fix")?.textContent).toBe("Fix"));
  },
};

/** Opens the first tile's details. */
async function openDetails(root: HTMLElement) {
  const [first] = await items(root, ".titem .ti-main");
  await userEvent.click(first);
  await waitFor(() => expect(root.querySelector(".tpop")).not.toBeNull());
}

export const DetailsClickOutside: StoryObj = {
  name: "Details close on a click outside",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>("section.tilesbar")!.parentElement!);
    await waitFor(() => expect(canvasElement.querySelector(".tpop")).toBeNull());
  },
};

export const DetailsEscape: StoryObj = {
  name: "Escape closes the details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(canvasElement.querySelector(".tpop")).toBeNull());
  },
};

export const DetailsPlanTap: StoryObj = {
  name: "A compartment tapped closes the details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await tapCompartment(canvasElement, 1);
    await waitFor(() => expect(canvasElement.querySelector(".tpop")).toBeNull());
  },
};

export const ProblemPlanTap: StoryObj = {
  name: "A compartment with a problem tapped shows its tile's problem",
  render: bar(bedTooSmall()),
  async play({ canvasElement }) {
    const [first] = await items(canvasElement, ".titem.problem .ti-main");
    await userEvent.click(first);
    await tapCompartment(canvasElement, 1);
    await waitFor(() => expect(canvasElement.querySelector(".titem.problem.on")).not.toBeNull());
    await expect(canvasElement.querySelector(".tpop .btn.fix")).not.toBeNull();
  },
};
