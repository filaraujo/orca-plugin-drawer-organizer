import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [storybookTest({ configDir: ".storybook", tags: { include: ["play"] } })],
  test: {
    name: "stories",
    browser: { enabled: true, headless: true, provider: playwright(), instances: [{ browser: "chromium" }], screenshotFailures: false },
  },
});
