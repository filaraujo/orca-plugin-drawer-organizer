import type { Meta, StoryObj } from "@storybook/html-vite";
import { createRoot } from "react-dom/client";
import { expect, waitFor } from "storybook/test";
import { type Toast, type ToastKind, Toasts } from "../app/components/Toasts/Toasts.js";
import { fakeAccount } from "./account.js";

/** The toasts at the bottom of the window: a design synced, and the plain and error kinds. */
export default { title: "Home/Toasts", tags: ["play"] } satisfies Meta;

/** The stack, holding the toasts `fill` raises. */
function stack(fill: (toast: (text: string, kind?: ToastKind) => void) => void) {
  return () => {
    const toasts: Toast[] = [];
    fill((text, kind = "ok") => toasts.push({ id: toasts.length, text, kind }));
    const el = document.createElement("div");
    el.className = "toasts";
    el.setAttribute("aria-live", "polite");
    createRoot(el).render(<Toasts toasts={toasts} />);
    return el;
  };
}

/** The first toast of `kind`, once it is drawn. */
const drawn = (canvas: HTMLElement, kind: ToastKind) => waitFor(() => canvas.querySelector(`.toast.${kind}`) ?? Promise.reject(new Error(`no .toast.${kind}`)));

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
    const t = await drawn(canvasElement, "synced");
    await expect(t.textContent).toBe("“Cutlery tray” synced");
    await expect(t.querySelector("svg")).not.toBeNull();
  },
};

export const Ok: StoryObj = {
  name: "Done",
  render: stack((toast) => toast("Saved 4 files to Downloads (Cutlery tray.zip)", "ok")),
  async play({ canvasElement }) {
    const t = await drawn(canvasElement, "ok");
    await expect(t.querySelector("svg")).toBeNull();
  },
};

export const Err: StoryObj = {
  name: "Error",
  render: stack((toast) => toast("Can't move it further: a compartment would be under 5 mm.", "err")),
  async play({ canvasElement }) {
    await expect(await drawn(canvasElement, "err")).not.toBeNull();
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
    await waitFor(() => expect(canvasElement.querySelectorAll(".toast")).toHaveLength(3));
  },
};
