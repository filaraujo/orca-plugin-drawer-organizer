import type { Meta, StoryObj } from "@storybook/html-vite";
import { expect } from "storybook/test";
import { type ToastKind, toastStack } from "../app/toasts.js";
import { fakeAccount } from "./account.js";

/** The toasts at the bottom of the window: a design synced, and the plain and error kinds. */
export default { title: "Home/Toasts", tags: ["play"] } satisfies Meta;

/** A stack that keeps its toasts, filled by `fill`. */
function stack(fill: (toast: (text: string, kind?: ToastKind) => void) => void) {
  return () => {
    const { el, toast } = toastStack({ linger: true });
    fill(toast);
    return el;
  };
}

/** "Cutlery tray" was Not synced (say, made offline); it uploads later, as the app toasts it. */
function synced() {
  return stack((toast) => {
    const { emit } = fakeAccount({ held: { d1: "not-synced" }, names: { d1: "Cutlery tray" }, toast: (text) => toast(text, "synced") });
    emit({ type: "synced", id: "d1" });
  });
}

export const Synced: StoryObj = {
  name: "A design synced",
  render: synced(),
  async play({ canvasElement }) {
    const t = canvasElement.querySelector(".toast.synced");
    await expect(t?.textContent).toBe("“Cutlery tray” synced");
    await expect(t?.querySelector("svg")).not.toBeNull();
  },
};

export const Ok: StoryObj = {
  name: "Done",
  render: stack((toast) => toast("Saved 4 files to Downloads (Cutlery tray.zip)", "ok")),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".toast.ok svg")).toBeNull();
  },
};

export const Err: StoryObj = {
  name: "Error",
  render: stack((toast) => toast("Can't move it further: a compartment would be under 5 mm.", "err")),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".toast.err")).not.toBeNull();
  },
};

export const Stacked: StoryObj = {
  name: "Stacked",
  render: stack((toast) => {
    toast("“Cutlery tray” synced", "synced");
    toast("Saved 4 files to Downloads (Cutlery tray.zip)", "ok");
    toast("Autosave failed: disk full", "err");
  }),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelectorAll(".toast")).toHaveLength(3);
  },
};
