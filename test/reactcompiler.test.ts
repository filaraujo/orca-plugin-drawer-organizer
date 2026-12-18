import { describe, expect, it } from "vitest";
import { compileReact } from "../scripts/react-compiler.mjs";

describe("the React Compiler (ADR 0031)", () => {
  // It skips a component it can't compile without saying so (it did under Babel 8, on a prop default), and then
  // nothing is memoised: the compiled code is the only sign it ran.
  it("compiles a component with a prop default", async () => {
    const source = `import { useState } from "react";
export function Counter({ start = 0 }: { start?: number }) {
  const [n, setN] = useState(start);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}`;
    expect(await compileReact(source, "counter.tsx")).toContain('from "react/compiler-runtime"');
  });
});
