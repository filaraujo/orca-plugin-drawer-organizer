import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/**
 * A story's view in a `div` with `style`. `then` runs once on that `div` when it's drawn, before the
 * play: a tab clicked, everything but one part hidden.
 */
export function Mounted({ style, then, children }: { style?: CSSProperties; then?: (el: HTMLElement) => void; children: ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [first] = useState(() => then);
  useLayoutEffect(() => first?.(el.current!), [first]);
  return (
    <div ref={el} style={style}>
      {children}
    </div>
  );
}
