import { configDefaults, defineConfig } from "vitest/config";
import pkg from "./package.json" with { type: "json" };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // .claude/worktrees holds agents' checkouts of this repo: their tests are not this one's.
  test: { exclude: [...configDefaults.exclude, ".claude/**"] },
});
