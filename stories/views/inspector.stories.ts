import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor } from "storybook/test";
import { newDesign, setNotch, splitCell } from "../../src/core/index.js";
import { clearBody } from "./account.js";
import { editorPart, tapCompartment, tapLine } from "./editor.js";
import { example } from "./home.js";

/** The editor's inspector: the Selection tab for what's tapped on the plan, the Design tab's sections. */
export default {
  title: "Editor/Inspector",
  tags: ["play"],
  beforeEach: () => clearBody,
} satisfies Meta;

const inspector = () => editorPart(example("Cutlery tray"), "[data-inspector]", "340px", true);
const head = (root: HTMLElement) => root.querySelector("[data-panel]")?.textContent ?? "";
/** The inspector's `label` tab, once React has drawn it. */
const tab = (root: HTMLElement, label: string) =>
  waitFor(() => {
    const b = [...root.querySelectorAll<HTMLButtonElement>('[role="group"] > button')].find((x) => x.textContent === label);
    if (!b) throw new Error(`no ${label} tab`);
    return b;
  });
const section = (root: HTMLElement, key: string) => {
  const el = root.querySelector<HTMLElement>(`[data-sec="${key}"]`);
  if (!el) throw new Error(`no ${key} section`);
  return el;
};

export const Drawer: StoryObj = {
  name: "Selection · nothing tapped, the pieces",
  render: inspector,
  async play({ canvasElement }) {
    await waitFor(() => expect(head(canvasElement)).toContain("Tap a compartment, a wall, a seam or a gap."));
    await expect(canvasElement.querySelectorAll("[data-piece]").length).toBeGreaterThan(0);
  },
};

const sizeSwitch = (root: HTMLElement, label: string) => {
  const b = [...root.querySelectorAll<HTMLButtonElement>('[aria-label="Size shown"] > button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`no ${label} switch`);
  return b;
};
const pieceRows = (root: HTMLElement) => [...root.querySelectorAll("[data-piece]")].map((x) => x.textContent);

/** The switch picks the size every piece's row shows, and a compartment's Piece section keeps the choice (#559). */
export const PieceSizes: StoryObj = {
  name: "Selection · the pieces' sizes, Outer or Inner",
  render: inspector,
  async play({ canvasElement }) {
    await waitFor(() => expect(canvasElement.querySelectorAll("[data-piece]").length).toBeGreaterThan(0));
    await expect(sizeSwitch(canvasElement, "Outer").getAttribute("aria-pressed")).toBe("true");
    const outer = pieceRows(canvasElement);
    await userEvent.click(sizeSwitch(canvasElement, "Inner"));
    await waitFor(() => expect(pieceRows(canvasElement)).not.toEqual(outer));
    await tapCompartment(canvasElement);
    await waitFor(() => expect(head(canvasElement)).toContain("Compartment"));
    await expect(sizeSwitch(canvasElement, "Inner").getAttribute("aria-pressed")).toBe("true");
    await expect(canvasElement.querySelectorAll("[data-piece]").length).toBe(1);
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

/** A corner compartment, sized by both a W and a D row. */
function corner() {
  const d = newDesign("Corner", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = splitCell(d.layout, "c1", "y", [{ mm: 60 }]);
  return editorPart(d, "[data-inspector]", "340px", true);
}

/**
 * Leaving a typed size for Split commits it on pointerdown, before the click: a Split moved down by the
 * size's error line in between loses the click (#478).
 */
export const CompartmentRefusedSize: StoryObj = {
  name: "Selection · compartment, a refused size leaves Split in place",
  render: corner,
  async play({ canvasElement }) {
    await tapCompartment(canvasElement);
    const box = await waitFor(() => {
      const el = canvasElement.querySelector<HTMLInputElement>('[data-panel] input[aria-label="Width"]');
      expect(canvasElement.querySelector('[data-panel] input[aria-label="Depth"]'), "a D row too").toBeTruthy();
      return el!;
    });
    const split = [...canvasElement.querySelectorAll<HTMLButtonElement>("[data-panel] button")].find((b) => b.textContent?.trim() === "Split")!;
    const top = split.getBoundingClientRect().top;
    await userEvent.clear(box);
    await userEvent.type(box, "9999");
    box.blur();
    await waitFor(() => expect(head(canvasElement)).toContain("Between"));
    await expect(split.getBoundingClientRect().top, "Split's top").toBe(top);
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
  return editorPart(d, "[data-inspector]", "340px", true);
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

/** One notched wall, to give its notch a width of its own (#433). */
function notchedWall() {
  const d = newDesign("Notched wall", { w: 200, d: 150, h: 50 }, { w: 256, d: 256 });
  d.layout = splitCell(d.layout, "c1", "x", [{ mm: 100 }]);
  d.layout = setNotch(d.layout, "d1", {});
  return editorPart(d, "[data-inspector]", "340px", true);
}

const notchField = (root: HTMLElement, f: string) => {
  const el = root.querySelector<HTMLInputElement>(`[data-field="notch.${f}"] input`);
  if (!el) throw new Error(`no notch ${f} field`);
  return el;
};
/** Whether the notch field says what Design's value is, as one with a value of its own does. */
const ownNotch = (root: HTMLElement, f: string) => !!notchField(root, f).closest<HTMLElement>("[data-field]")?.title.startsWith("Design: ");

export const WallNotchSize: StoryObj = {
  name: "Selection · wall, its own notch width",
  render: notchedWall,
  async play({ canvasElement }) {
    await tapLine(canvasElement);
    await waitFor(() => expect(notchField(canvasElement, "width").value).toBe("50"));
    await expect(notchField(canvasElement, "depthRatio").value).toBe("20");
    const w = notchField(canvasElement, "width");
    await userEvent.clear(w);
    await userEvent.type(w, "25{enter}");
    w.blur();
    await waitFor(() => expect(ownNotch(canvasElement, "width")).toBe(true));
    await expect(notchField(canvasElement, "width").value).toBe("25");
    const reset = [...canvasElement.querySelectorAll<HTMLButtonElement>("[data-panel] button")].find((b) => b.textContent === "Reset");
    await expect(reset).toBeTruthy();
    await userEvent.click(reset!);
    await waitFor(() => expect(notchField(canvasElement, "width").value).toBe("50"));
    await expect(ownNotch(canvasElement, "width")).toBe(false);
    const wide = notchField(canvasElement, "width");
    await userEvent.clear(wide);
    await userEvent.type(wide, "500{enter}");
    wide.blur();
    await waitFor(() => expect(head(canvasElement)).toContain("That notch can't be built on this divider."));
    await userEvent.type(notchField(canvasElement, "width"), "{Escape}");
    await waitFor(() => expect(notchField(canvasElement, "width").value).toBe("50"));
    await expect(head(canvasElement)).not.toContain("can't be built");
  },
};

export const WallNotchUndo: StoryObj = {
  name: "Selection · wall, Undo drops a refused notch width",
  render: notchedWall,
  async play({ canvasElement }) {
    await tapLine(canvasElement);
    const w = await waitFor(() => notchField(canvasElement, "width"));
    await userEvent.clear(w);
    await userEvent.type(w, "25{enter}");
    w.blur();
    await waitFor(() => expect(notchField(canvasElement, "width").value).toBe("25"));
    const wide = notchField(canvasElement, "width");
    await userEvent.clear(wide);
    await userEvent.type(wide, "500{enter}");
    wide.blur();
    await waitFor(() => expect(head(canvasElement)).toContain("That notch can't be built on this divider."));
    await userEvent.click(canvasElement.querySelector<HTMLButtonElement>('[aria-label="Undo"]')!);
    await waitFor(() => expect(notchField(canvasElement, "width").value).toBe("50"));
    await expect(ownNotch(canvasElement, "width")).toBe(false);
    await expect(head(canvasElement)).not.toContain("can't be built");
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
    await waitFor(() => expect([...canvasElement.querySelectorAll('[data-sec] > button > :first-child')].map((n) => n.textContent)).toEqual(["Drawer", "Printer bed", "Clearance", "Walls", "Dividers", "Finish"]));
  },
};

/** The Design tab with the `key` section open. */
const open = (key: string): StoryObj["play"] =>
  async function play({ canvasElement }) {
    await userEvent.click(await tab(canvasElement, "Design"));
    const sec = await waitFor(() => section(canvasElement, key));
    await userEvent.click(sec.querySelector<HTMLElement>("button[aria-expanded]")!);
    await waitFor(() => expect(section(canvasElement, key).querySelector("button[aria-expanded]")?.ariaExpanded).toBe("true"));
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
    await waitFor(() => expect(section(ctx.canvasElement, "bed").querySelector("[data-error]:not([hidden])")?.textContent).toBe("Leaves no usable bed"), { timeout: 3000 });
  },
};
