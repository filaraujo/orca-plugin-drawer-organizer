import { useState } from "react";

// A prop default: the React Compiler skipped such a component under Babel 8 without saying so (test/reactcompiler.test.ts).
export function Counter({ start = 0 }: { start?: number }) {
  const [n, setN] = useState(start);
  return <button onClick={() => setN(n + 1)}>{n}</button>;
}
