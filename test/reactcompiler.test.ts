import { join } from "node:path";
import { createServer } from "vite";
import { describe, expect, it } from "vitest";
import { appShared } from "../vite.config.js";

describe("the React Compiler (ADR 0031)", () => {
  // It skips a component it can't compile without saying so (it did under Babel 8, on a prop default), and then
  // nothing is memoised: the compiled code is the only sign it ran. This goes through the plugins every build
  // shares (vite.config.ts), the app's and Storybook's.
  it("compiles a component with a prop default", async () => {
    const root = join(import.meta.dirname, "..");
    const server = await createServer({ ...appShared(), configFile: false, root, logLevel: "silent", server: { middlewareMode: true, ws: false }, optimizeDeps: { noDiscovery: true } });
    try {
      expect((await server.transformRequest("/test/fixtures/counter.tsx"))?.code).toContain("compiler-runtime");
    } finally {
      await server.close();
    }
  }, 30_000);
});
