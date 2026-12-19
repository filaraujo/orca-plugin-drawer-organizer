import type { Meta, StoryObj } from "@storybook/html-vite";
import { createRoot } from "react-dom/client";
import { expect, waitFor } from "storybook/test";
import { type Toast, type ToastKind, Toasts } from "../app/components/Toasts/Toasts.js";
import { ToastsView, toastStack } from "../app/toasts.js";
import { mount } from "./mount.js";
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

/** The app's own stack: toasts pile up in order, in the live region. */
export const Stacked: StoryObj = {
  name: "Stacked",
  render: () => {
    const stack = toastStack({ lifetime: () => 60_000 });
    const { toast } = stack;
    toast("“Cutlery tray” synced", "synced");
    toast("Saved 4 files to Downloads (Cutlery tray.zip)", "ok");
    toast("Autosave failed: disk full", "err");
    return mount(<ToastsView stack={stack} />);
  },
  async play({ canvasElement }) {
    const stack = canvasElement.querySelector(".toasts");
    await expect(stack?.getAttribute("aria-live")).toBe("polite");
    await waitFor(() => expect([...canvasElement.querySelectorAll(".toast")].map((t) => t.className)).toEqual(["toast synced", "toast ok", "toast err"]));
  },
};

/** Each toast goes after its lifetime (here 300 ms, the error 900 ms), the others stay. */
export const GoesAway: StoryObj = {
  name: "Goes away",
  render: () => {
    const stack = toastStack({ lifetime: (kind) => (kind === "err" ? 900 : 300) });
    const { toast } = stack;
    toast("Saved 4 files to Downloads (Cutlery tray.zip)", "ok");
    toast("Autosave failed: disk full", "err");
    return mount(<ToastsView stack={stack} />);
  },
  async play({ canvasElement }) {
    await drawn(canvasElement, "err");
    await waitFor(() => expect(canvasElement.querySelector(".toast.ok")).toBeNull());
    await expect(canvasElement.querySelector(".toast.err")).not.toBeNull();
    await waitFor(() => expect(canvasElement.querySelector(".toast")).toBeNull());
  },
};
