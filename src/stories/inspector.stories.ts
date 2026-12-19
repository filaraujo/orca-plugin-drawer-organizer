import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { newDesign, setNotch, splitCell } from "../core/index.js";
import { clearBody } from "./account.js";
import { clearOffstage, editorPart, offstageEditor, tapCompartment, tapLine } from "./editor.js";
import { example } from "./home.js";

/** The editor's inspector: the Selection tab for what's tapped on the plan, the Design tab's sections. */
export default {
  title: "Editor/Inspector",
  tags: ["play"],
  beforeEach: () => () => {
    clearOffstage();
    clearBody();
  },
} satisfies Meta;

const inspector = () => editorPart(offstageEditor(example("Cutlery tray")), "aside.inspector", "340px", true);
const head = (root: HTMLElement) => root.querySelector(".insp-panel")?.textContent ?? "";
/** The inspector's `label` tab, once React has drawn it. */
const tab = (root: HTMLElement, label: string) =>
  waitFor(() => {
    const b = [...root.querySelectorAll<HTMLButtonElement>(".seg.tabs button")].find((x) => x.textContent === label);
    if (!b) throw new Error(`no ${label} tab`);
    return b;
  });
const section = (root: HTMLElement, key: string) => {
  const el = root.querySelector<HTMLElement>(`.dsec[data-sec="${key}"]`);
  if (!el) throw new Error(`no ${key} section`);
  return el;
};

export const Drawer: StoryObj = {
  name: "Selection · nothing tapped, the pieces",
  render: inspector,
  async play({ canvasElement }) {
    await waitFor(() => expect(head(canvasElement)).toContain("Tap a compartment, a wall, a seam or a gap."));
    await expect(canvasElement.querySelectorAll(".prow").length).toBeGreaterThan(0);
  },
};

export const Compartment: StoryObj = {
  name: "Selection · compartment",
  render: inspector,
  async play({ canvasElement }) {
    await tapCompartment(canvasElement);
    await waitFor(() => expect(head(canvasElement)).toContain("Compartment"));
    await expect(head(canvasElement)).toContain("Split");
  },
};

export const Wall: StoryObj = {
  name: "Selection · wall",
  render: inspector,
  async play({ canvasElement }) {
    await tapLine(canvasElement);
    await waitFor(() => expect(head(canvasElement)).not.toContain("Tap a compartment"));
  },
};

/** A wall notched at its centre, where another wall meets it: the notch is left out (#302). */
function notchOnTee() {
  const d = newDesign("Notch on a T", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c2", "y", [{ mm: 60 }]);
  d.layout = setNotch(d.layout, "d1", {});
  return editorPart(offstageEditor(d), "aside.inspector", "340px", true);
}

export const WallNotchLeftOut: StoryObj = {
  name: "Selection · wall, notch left out at a T",
  render: notchOnTee,
  async play({ canvasElement }) {
    await tapLine(canvasElement);
    await waitFor(() => expect(head(canvasElement)).toContain("Finger notch"));
    await expect(head(canvasElement)).toContain("Left out: another divider meets this one where the notch would go.");
  },
};

export const Seam: StoryObj = {
  name: "Selection · seam",
  render: inspector,
  async play({ canvasElement }) {
    await tapLine(canvasElement, true);
    await waitFor(() => expect(head(canvasElement)).toContain("Seam"));
  },
};

export const DesignTab: StoryObj = {
  name: "Design · sections closed",
  render: inspector,
  async play({ canvasElement }) {
    await userEvent.click(await tab(canvasElement, "Design"));
    await waitFor(() => expect([...canvasElement.querySelectorAll(".dsec-h .name")].map((n) => n.textContent)).toEqual(["Drawer", "Printer bed", "Clearance", "Walls", "Dividers", "Finish"]));
  },
};

/** The Design tab with the `key` section open. */
const open = (key: string): StoryObj["play"] =>
  async function play({ canvasElement }) {
    await userEvent.click(await tab(canvasElement, "Design"));
    const sec = await waitFor(() => section(canvasElement, key));
    await userEvent.click(sec.querySelector<HTMLElement>(".dsec-h")!);
    await waitFor(() => expect(section(canvasElement, key).classList.contains("open")).toBe(true));
  };

export const DrawerOpen: StoryObj = { name: "Design · Drawer open", render: inspector, play: open("drawer") };
export const BedOpen: StoryObj = { name: "Design · Printer bed open", render: inspector, play: open("bed") };
export const ClearanceOpen: StoryObj = { name: "Design · Clearance open", render: inspector, play: open("clearance") };
export const WallsOpen: StoryObj = { name: "Design · Walls open", render: inspector, play: open("walls") };
export const DividersOpen: StoryObj = { name: "Design · Dividers open", render: inspector, play: open("dividers") };
export const FinishOpen: StoryObj = { name: "Design · Finish open", render: inspector, play: open("finish") };

export const FieldError: StoryObj = {
  name: "Design · field error",
  render: inspector,
  async play(ctx) {
    await open("bed")!(ctx as never);
    const margin = section(ctx.canvasElement, "bed").querySelector<HTMLInputElement>('input[aria-label="Bed margin"]')!;
    await userEvent.clear(margin);
    await userEvent.type(margin, "200");
    await userEvent.tab();
    await waitFor(() => expect(section(ctx.canvasElement, "bed").querySelector(".errt:not([hidden])")?.textContent).toBe("Leaves no usable bed"), { timeout: 3000 });
  },
};
