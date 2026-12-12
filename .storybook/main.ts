// Storybook for checking the 2D plan by eye (#170, docs/adr/0019): dev only,
// never part of build:web, build or deploy. `npm run storybook` runs it.
import { readFileSync } from "node:fs";
import type { StorybookConfig } from "@storybook/html-vite";

/** The app's own styles, from its page, so the plan looks as it does in the editor. */
const appStyle = readFileSync(new URL("../src/app/index.html", import.meta.url), "utf8").match(/<style>[\s\S]*?<\/style>/)?.[0];
if (!appStyle) throw new Error("src/app/index.html has no <style>");

/** Scenario layout: the steps in a row, the check list under them. */
const scenarioStyle = `<style>
  .sc { display:flex; flex-direction:column; gap:16px; padding:16px; }
  .sc-steps { display:flex; flex-wrap:wrap; gap:16px; align-items:flex-start; }
  .sc-step { margin:0; display:flex; flex-direction:column; gap:6px; background:#fff; border:1px solid var(--line); border-radius:12px; padding:8px; }
  .sc-step figcaption { font-size:13px; font-weight:500; color:var(--ink2); padding:0 4px; }
  .sc-plan { position:relative; }
  .sc-live { position:relative; }
  .sc-reset { margin-left:8px; font:inherit; font-size:12px; padding:2px 10px; border:1px solid var(--line); border-radius:12px; background:#fff; color:var(--ink2); cursor:pointer; }
  .sc-plan svg { display:block; overflow:visible; }
  .sc-sizes { width:300px; padding:0 4px; }
  .sc-check ul { margin:6px 0 0; padding-left:20px; font-size:13px; line-height:1.6; }
</style>`;

const config: StorybookConfig = {
  stories: ["../src/scenarios/*.stories.ts"],
  framework: { name: "@storybook/html-vite", options: {} },
  previewHead: (head) => `${head}${appStyle}${scenarioStyle}`,
  core: { disableTelemetry: true },
};

export default config;
