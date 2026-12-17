import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { clearBody } from "./account.js";
import { example, mountHome, saved } from "./home.js";

/** The Settings tab's card: the defaults a new design starts from. */
export default {
  title: "Settings/Defaults",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

/** Home on its Settings tab, showing only its body: the card's styles are scoped under `.settings`. */
function card(opts: Parameters<typeof mountHome>[0] = {}) {
  return () => {
    const { root } = mountHome(opts);
    [...root.querySelectorAll<HTMLButtonElement>("nav .tab")].find((b) => b.textContent === "Settings")!.click();
    return root.querySelector<HTMLElement>(".settings")!;
  };
}

export const Defaults: StoryObj = {
  name: "Defaults",
  render: card(),
  async play({ canvasElement }) {
    await expect([...canvasElement.querySelectorAll(".sec .st")].map((s) => s.textContent)).toEqual(["Printer bed", "Fit and clearance", "Walls", "Dividers", "Finish"]);
    await expect(canvasElement.querySelector<HTMLButtonElement>(".acts .btn")?.disabled, "no designs to copy from").toBe(true);
  },
};

export const CopyFrom: StoryObj = {
  name: "Copy from a design",
  render: card({ designs: [saved("Cutlery tray", example("Cutlery tray")), saved("Spice rows", example("Spice rows"))] }),
  async play({ canvasElement }) {
    await userEvent.click(canvasElement.querySelector<HTMLButtonElement>(".acts .btn")!);
    await waitFor(() => expect([...document.querySelectorAll(".menu .mi")].map((m) => m.textContent)).toEqual(["Cutlery tray", "Spice rows"]));
  },
};
