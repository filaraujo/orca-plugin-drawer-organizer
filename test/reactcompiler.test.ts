import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compileReact } from "../scripts/react-compiler.mjs";

describe("the React Compiler (ADR 0031)", () => {
  // It skips a component it can't compile without saying so (it did under Babel 8, on a prop default), and then
  // nothing is memoised: the compiled code is the only sign it ran.
  it("compiles the check component, with its prop default", async () => {
    const code = await compileReact(join(import.meta.dirname, "../src/stories/reactcheck.tsx"));
    expect(code).toContain('from "react/compiler-runtime"');
  });
});
