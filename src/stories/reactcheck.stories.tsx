import type { Meta, StoryObj } from "@storybook/html-vite";
import { createRoot, type Root } from "react-dom/client";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ReactCheck } from "./reactcheck.js";

/** The React setup works in Storybook: a `.tsx` story mounts a component with `createRoot`, as moved views will (ADR 0031). */
let root: Root | undefined;

export default {
  title: "Tooling/React",
  tags: ["play"],
  // Unmount the last story's root, as a moved view unmounts when its region goes.
  beforeEach: () => () => root?.unmount(),
} satisfies Meta;

export const Counter: StoryObj = {
  name: "A React component",
  render: () => {
    const el = document.createElement("div");
    root = createRoot(el);
    root.render(<ReactCheck start={2} />);
    return el;
  },
  async play({ canvasElement }) {
    // createRoot renders after this function starts, so wait for it.
    const button = await within(canvasElement).findByRole("button");
    await expect(button.textContent).toBe("Clicked 2 times");
    await userEvent.click(button);
    await waitFor(() => expect(button.textContent).toBe("Clicked 3 times"));
  },
};
