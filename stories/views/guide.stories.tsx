import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { expect, userEvent, waitFor } from "storybook/test";
import { Guide } from "../../src/app/components/Guide/Guide.js";
import type { GuideSpot } from "../../src/app/guidelinks.js";

/** The Guide tab: the guide view Home shows, with the pages built from `docs/guide`. */
export default { title: "Guide/Pages", tags: ["play"] } satisfies Meta;

/** The guide on `start`, still live: the side list, picker and pager links move between pages in place. */
function Live({ start, back }: { start: GuideSpot; back?: string }) {
  const [at, setAt] = useState(start);
  const deps = { go: setAt, href: () => "#", toast() {}, designs() {} };
  return <Guide deps={deps} slug={at.page} back={back ? { name: back, resume() {} } : null} path={`/guide/${at.page}`} />;
}

/** Home's body opened on a guide spot. `back` names the design the guide was opened from. */
function guide(spot: GuideSpot, back?: string) {
  return () => (
    <div className="home-body">
      <Live start={spot} back={back} />
    </div>
  );
}

const page = (slug: string, title: string, lead: string): StoryObj => ({
  name: title,
  render: guide({ page: slug, anchor: "" }),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector("article h1")?.textContent).toBe(title);
    await expect(canvasElement.querySelector("article h1")?.previousElementSibling?.textContent).toBe(lead);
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
    await expect(canvasElement.querySelector("article [data-section='walls']")).not.toBeNull();
  },
};

export const BackToDesign: StoryObj = {
  name: "Opened from a design",
  render: guide({ page: "settings", anchor: "" }, "Cutlery tray"),
  async play({ canvasElement }) {
    await expect([...canvasElement.querySelectorAll('button[title^="Back to"]')].map((b) => b.textContent)).toEqual(["Back to Cutlery tray", "Back to Cutlery tray"]);
  },
};

export const NoSuchPage: StoryObj = {
  name: "No such page",
  render: guide({ page: "nope", anchor: "" }),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector("h1")?.textContent).toBe("There's no guide page here");
    await expect(canvasElement.querySelector<HTMLSelectElement>('select[aria-label="Guide page"]')?.value).toBe("");
  },
};

export const Next: StoryObj = {
  name: "Next page",
  render: guide({ page: "index", anchor: "" }),
  async play({ canvasElement }) {
    await userEvent.click(canvasElement.querySelector<HTMLElement>('nav[aria-label="Previous and next page"] a:last-child')!);
    await waitFor(() => expect(canvasElement.querySelector("article h1")?.textContent).toBe("Install"));
  },
};
