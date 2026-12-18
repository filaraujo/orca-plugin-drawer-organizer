import { useState } from "react";

/** A counter that checks the React setup (ADR 0031): TSX, the automatic runtime, the React Compiler and the hooks lint. Never shipped. */
export function ReactCheck({ start = 0 }: { start?: number }) {
  const [count, setCount] = useState(start);
  return (
    <button type="button" className="btn" onClick={() => setCount(count + 1)}>
      Clicked {count} times
    </button>
  );
}
