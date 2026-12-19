import type { ReactNode } from "react";
import { ICONS } from "./dom.js";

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

/** `pictureToggles()` from `dom.ts`, as a component: buttons with a picture, each on or off by itself. */
export function PictureToggles({ options }: { options: { label: string; picture: ReactNode; on: boolean; onToggle: (on: boolean) => void }[] }) {
  return (
    <div className="pseg" role="group">
      {options.map((o) => (
        <button key={o.label} type="button" className={o.on ? "on" : ""} aria-pressed={o.on} onClick={() => o.onToggle(!o.on)}>
          {o.picture}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  );
}
