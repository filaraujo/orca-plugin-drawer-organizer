import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { Design } from "../core/index.js";
import { editorCleanup, editorPart } from "./editor.js";
import { bedTooSmall, example } from "./home.js";

/** The tiles bar under the plan: a tile per printed piece, problems in red, details behind a click. */
export default { title: "Editor/Tiles bar", tags: ["play"], beforeEach: editorCleanup } satisfies Meta;

/** The bar alone at the plan's width; room above it for a tile's details, which open upward. */
function bar(design: Design) {
  return () => editorPart(design, 'section[aria-label="Compartments"]', "860px", false, { paddingTop: 200 });
}
/** A tile with a problem: its button says so. */
const PROBLEM = '[data-key] > button[aria-label$=", has a problem"]';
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
    await expect([...(await items(canvasElement, "[data-key] > button"))].map((e) => e.getAttribute("aria-label"))).toEqual(["A", "B", "C", "D"]);
  },
};

export const Many: StoryObj = {
  name: "Many tiles",
  render: bar(example("Bits and drivers")),
  play: async ({ canvasElement }) => void (await items(canvasElement, "[data-key]")),
};

export const Problems: StoryObj = {
  name: "Problems",
  render: bar(bedTooSmall()),
  play: async ({ canvasElement }) => void (await items(canvasElement, PROBLEM)),
};

export const Details: StoryObj = {
  name: "A tile's details",
  render: bar(example("Cutlery tray")),
  async play({ canvasElement }) {
    const [first] = await items(canvasElement, "[data-key] > button");
    await userEvent.click(first);
    await waitFor(() => expect(canvasElement.querySelector("[data-tile-pop]")).not.toBeNull());
  },
};

export const ProblemDetails: StoryObj = {
  name: "A problem and its fix",
  render: bar(bedTooSmall()),
  async play({ canvasElement }) {
    const [first] = await items(canvasElement, PROBLEM);
    await userEvent.click(first);
    await waitFor(() => expect(canvasElement.querySelector("[data-tile-pop] [data-fix]")?.textContent).toBe("Fix"));
  },
};
