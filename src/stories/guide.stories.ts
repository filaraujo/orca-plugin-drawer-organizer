import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import type { GuideSpot } from "../app/guidelinks.js";
import { mountHome } from "./home.js";

/** The Guide tab: the real guide view Home shows, with the pages built from `docs/guide`. */
export default { title: "Guide/Pages", tags: ["play"] } satisfies Meta;

/**
 * Home's body opened on a guide spot, still live: the side list, picker and pager links move
 * between pages in place. `back` names the design the guide was opened from.
 */
function guide(spot: GuideSpot, back?: string) {
  return () => {
    const { root, home } = mountHome();
    home.openGuide(spot, back ? { name: back, resume() {} } : undefined);
    return root.querySelector<HTMLElement>(".home-body")!;
  };
}

const page = (slug: string, title: string, lead: string): StoryObj => ({
  name: title,
  render: guide({ page: slug, anchor: "" }),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".prose h1")?.textContent).toBe(title);
    await expect(canvasElement.querySelector(".prose .lead")?.textContent).toBe(lead);
    await expect(canvasElement.querySelector(".navlist .nl.on")?.getAttribute("aria-current")).toBe("page");
  },
});

export const Overview = page("index", "Overview", "User guide");
export const Install = page("install", "Install", "Part 1 of 6");
export const FirstInsert = page("first-insert", "Your first insert", "Part 2 of 6");
export const Settings = page("settings", "Settings", "Part 3 of 6");
export const Printing = page("printing", "Printing tips", "Part 4 of 6");
export const HowItWorks = page("how-it-works", "How it works", "Part 5 of 6");
export const Faq = page("faq", "FAQ and troubleshooting", "Part 6 of 6");

export const Section: StoryObj = {
  name: "Settings · Walls section",
  render: guide({ page: "settings", anchor: "walls" }),
  async play({ canvasElement }) {
    await expect([...canvasElement.querySelectorAll(".navlist .sub a")].map((a) => a.textContent)).toContain("Walls");
    await expect(canvasElement.querySelector(".prose [data-section='walls']")).not.toBeNull();
  },
};

export const BackToDesign: StoryObj = {
  name: "Opened from a design",
  render: guide({ page: "settings", anchor: "" }, "Cutlery tray"),
  async play({ canvasElement }) {
    await expect([...canvasElement.querySelectorAll(".guide-back")].map((b) => b.textContent)).toEqual(["Back to Cutlery tray", "Back to Cutlery tray"]);
  },
};

export const NoSuchPage: StoryObj = {
  name: "No such page",
  render: guide({ page: "nope", anchor: "" }),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".guide-none h1")?.textContent).toBe("There's no guide page here");
    await expect(canvasElement.querySelector<HTMLSelectElement>(".guide-pick select")?.value).toBe("");
  },
};

export const Next: StoryObj = {
  name: "Next page",
  render: guide({ page: "index", anchor: "" }),
  async play({ canvasElement }) {
    await userEvent.click(canvasElement.querySelector<HTMLElement>(".pager .next")!);
    await waitFor(() => expect(canvasElement.querySelector(".prose h1")?.textContent).toBe("Install"));
  },
};
