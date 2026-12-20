import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Design } from "../../src/core/index.js";
import { editorCleanup, editorPart, tapCompartment } from "./editor.js";
import { bedTooSmall, example } from "./home.js";

/** The tiles bar under the plan: a tile per printed piece, problems in red, details behind a click. */
export default { title: "Editor/Tiles bar", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

const BAR = 'section[aria-label="Compartments"]';

/** The bar alone at the plan's width; room above it for a tile's details, which open upward. */
function bar(design: Design) {
  return () => editorPart(design, BAR, "860px", false, { paddingTop: 200 });
}
/** The bar's tiles, or only those with a problem, once it shows any. */
const tiles = (root: HTMLElement, problem = false) => within(root).findAllByRole("button", { name: problem ? /, has a problem$/ : /./, expanded: false, pressed: false });
/** The open tile's details. */
const details = (root: HTMLElement) => within(root).queryByRole("dialog");

export const Tiles: StoryObj = {
  name: "Tiles",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await expect((await tiles(canvasElement)).map((e) => e.ariaLabel)).toEqual(["A", "B", "C", "D"]);
  },
};

export const Many: StoryObj = {
  name: "Many tiles",
  render: bar(example("Bits and drivers")),
  play: async ({ canvasElement }) => void (await tiles(canvasElement)),
};

export const Problems: StoryObj = {
  name: "Problems",
  render: bar(bedTooSmall()),
  play: async ({ canvasElement }) => void (await tiles(canvasElement, true)),
};

export const Details: StoryObj = {
  name: "A tile's details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    const [first] = await tiles(canvasElement);
    await userEvent.click(first);
    await waitFor(() => expect(details(canvasElement)).not.toBeNull());
  },
};

export const ProblemDetails: StoryObj = {
  name: "A problem and its fix",
  render: bar(bedTooSmall()),
  async play({ canvasElement }) {
    const [first] = await tiles(canvasElement, true);
    await userEvent.click(first);
    await waitFor(() => within(details(canvasElement)!).getByRole("button", { name: "Fix" }));
  },
};

/** Opens the first tile's details. */
async function openDetails(root: HTMLElement) {
  const [first] = await tiles(root);
  await userEvent.click(first);
  await waitFor(() => expect(details(root)).not.toBeNull());
}

export const DetailsClickOutside: StoryObj = {
  name: "Details close on a click outside",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await userEvent.click(canvasElement.querySelector<HTMLElement>(BAR)!.parentElement!);
    await waitFor(() => expect(details(canvasElement)).toBeNull());
  },
};

export const DetailsEscape: StoryObj = {
  name: "Escape closes the details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(details(canvasElement)).toBeNull());
  },
};

export const DetailsPlanTap: StoryObj = {
  name: "A compartment tapped closes the details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    await openDetails(canvasElement);
    await tapCompartment(canvasElement, 1);
    await waitFor(() => expect(details(canvasElement)).toBeNull());
  },
};

export const ProblemPlanTap: StoryObj = {
  name: "A compartment with a problem tapped shows its tile's problem",
  render: bar(bedTooSmall()),
  async play({ canvasElement }) {
    const [first] = await tiles(canvasElement, true);
    await userEvent.click(first);
    await tapCompartment(canvasElement, 1);
    await waitFor(() => within(canvasElement).getByRole("button", { name: /, has a problem$/, pressed: true }));
    await expect(within(details(canvasElement)!).getByRole("button", { name: "Fix" })).toBeVisible();
  },
};
