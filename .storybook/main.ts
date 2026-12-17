import { readFileSync } from "node:fs";
import type { StorybookConfig } from "@storybook/html-vite";

const appStyle = readFileSync(new URL("../src/app/index.html", import.meta.url), "utf8").match(/<style>[\s\S]*?<\/style>/)?.[0];
if (!appStyle) throw new Error("src/app/index.html has no <style>");

const scenarioStyle = `<style>
  .sc { display:flex; flex-direction:column; gap:16px; padding:16px; }
  .sc-steps { display:flex; flex-wrap:wrap; gap:16px; align-items:flex-start; }
  .sc-step { margin:0; display:flex; flex-direction:column; gap:6px; background:#fff; border:1px solid var(--line); border-radius:12px; padding:8px; }
  .sc-step figcaption { font-size:13px; font-weight:500; color:var(--ink2); padding:0 4px; }
  .sc-plan { position:relative; }
  .sc-live { position:relative; }
  .sc-reset { margin-left:8px; font:inherit; font-size:12px; padding:2px 10px; border:1px solid var(--line); border-radius:12px; background:#fff; color:var(--ink2); cursor:pointer; }
  .sc-plan svg { display:block; overflow:visible; }
  .sc-sizes, .sc-panel { width:300px; padding:0 4px; }
  .sc-check ul { margin:6px 0 0; padding-left:20px; font-size:13px; line-height:1.6; }
</style>`;

const config: StorybookConfig = {
  stories: ["../src/scenarios/*.stories.ts", "../src/stories/*.stories.ts"],
  // Screens in the app's order, then by title: "Plan/1 Splits" before "Plan/2 Merges". Stories keep their file's order.
  storySorts: [{ order: ["Home", "Editor", "Plan", "Settings", "Guide", "Dialogs"], method: "alphabetical" }],
  framework: { name: "@storybook/html-vite", options: {} },
  previewHead: (head) => `${head}${appStyle}${scenarioStyle}`,
  core: { disableTelemetry: true },
};

export default config;
