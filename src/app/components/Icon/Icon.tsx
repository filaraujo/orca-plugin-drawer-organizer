import { ICONS } from "../../dom.js";

/** `icon()` from `dom.ts`, as a component. */
export function Icon({ name, size = 16, strokeWidth = 2 }: { name: keyof typeof ICONS | string; size?: number; strokeWidth?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? "" }}
    />
  );
}
