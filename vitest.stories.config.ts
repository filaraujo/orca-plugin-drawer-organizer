// The plan stories' play functions (#249), headless in Chromium through Storybook's
// Vitest addon: `npm run test:stories`. Apart from `npm test`, which needs no browser.
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // Only the stories tagged `play` (the Splits, Merges, Seams and Pieces and gaps rungs): the others are static.
  plugins: [storybookTest({ configDir: ".storybook", tags: { include: ["play"] } })],
  test: {
    name: "stories",
    // No screenshots, failing or not: nothing here is checked against a picture (docs/adr/0019).
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }], screenshotFailures: false },
  },
});
