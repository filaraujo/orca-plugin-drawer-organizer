import type { StorybookConfig } from "@storybook/react-vite";
import { appShared } from "../vite.config.js";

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
  .sc-check ul { margin:6px 0 0; padding-left:20px; list-style:disc; font-size:13px; line-height:1.6; }
</style>`;

const config: StorybookConfig = {
  stories: ["../test/scenarios/*.stories.@(ts|tsx)", "../test/stories/*.stories.@(ts|tsx)"],
  // Screens in the app's order, then by title: "Plan/1 Splits" before "Plan/2 Merges". Stories keep their file's order.
  storySorts: [{ order: ["Home", "Editor", "Plan", "Settings", "Guide", "Dialogs"], method: "alphabetical" }],
  framework: { name: "@storybook/react-vite", options: {} },
  // No docs pages: no prop tables to build.
  typescript: { reactDocgen: false },
  // The app's CSS comes from preview.ts (app.css) and from each component's own import, all in
  // Tailwind's layers (ADR 0033); these .sc-* rules are unlayered, so they outrank every app rule.
  previewHead: (head) => `${head}${scenarioStyle}`,
  // vite.config.ts builds the site (its root and output aren't Storybook's), so it isn't loaded whole:
  // viteFinal takes what every build shares, the React Compiler and the defines, with the guide's pictures inlined.
  core: { disableTelemetry: true, builder: { name: "@storybook/builder-vite", options: { viteConfigPath: null } } },
  viteFinal: (vite) => {
    const shared = appShared();
    return { ...vite, plugins: [...(vite.plugins ?? []), ...(shared.plugins ?? [])], define: { ...vite.define, ...shared.define } };
  },
};

export default config;
