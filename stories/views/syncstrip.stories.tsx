import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";
import { SyncStrip } from "../../src/app/components/YourDesigns/YourDesigns.js";
import { type Held, SAM, fakeAccount } from "./account.js";
import "../../src/app/components/HomeDesigns/HomeDesigns.css";

/** The strip above "Your designs" after a first sign-in (#323): the upload, then what stayed on this machine. */
export default { title: "Home/First sign-in strip", tags: ["play"] } satisfies Meta;

/** Signs in with `held` designs left over, runs `events`, and draws the strip as Home does. */
function strip(held: Record<string, Held>, run: (emit: ReturnType<typeof fakeAccount>["emit"]) => void, count = 20) {
  return () => {
    const { state, emit } = fakeAccount({ account: null, count, held });
    state.signedIn(SAM, true);
    emit({ type: "status", status: "syncing" });
    run(emit);
    return (
      <div className="home-right" style={{ padding: 24, maxWidth: 720 }}>
        <SyncStrip view={state.view} onShow={() => {}} onDismiss={() => state.dismissResult()} />
      </div>
    );
  };
}
const over = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`d${i}`, "too-large" as const]));

export const Uploading: StoryObj = {
  name: "Uploading",
  render: strip({}, (emit) => emit({ type: "uploading", done: 7, total: 12 })),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".strip.up")?.textContent).toContain("7 of 12");
  },
};

export const Result: StoryObj = {
  name: "Result · some left on this machine",
  render: strip(over(4), (emit) => emit({ type: "status", status: "synced" })),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".strip")?.textContent).toContain("20 designs synced. 4 stay on this machine only.");
    await expect(canvasElement.querySelector(".strip")?.textContent).not.toContain("holds");
  },
};

export const ResultOne: StoryObj = {
  name: "Result · one left on this machine",
  render: strip(over(1), (emit) => emit({ type: "status", status: "synced" })),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".strip")?.textContent).toContain("1 stays on this machine only");
  },
};

export const AllSynced: StoryObj = {
  name: "All synced · no strip",
  render: strip({}, (emit) => emit({ type: "status", status: "synced" }), 6),
  async play({ canvasElement }) {
    await expect(canvasElement.querySelector(".strip")).toBeNull();
  },
};
