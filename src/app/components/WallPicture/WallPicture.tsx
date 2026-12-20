import { cx } from "../../cx.js";
import { INK, TEAL } from "../../modelface.js";
import { PICTURE_SIZE, STROKE, WALL_NAMES, pictureShapes, type WallKey, type WallPictureInput } from "../../wallpicture.js";

/** The compartment's size picture: its four walls, and a zone on each that can move, to pick the wall a size row moves. */
export function WallPicture({ input, onPick }: { input: WallPictureInput; onPick: (key: WallKey) => void }) {
  const m = pictureShapes(input);
  return (
    <svg width={PICTURE_SIZE.w} height={PICTURE_SIZE.h} viewBox={`0 0 ${PICTURE_SIZE.w} ${PICTURE_SIZE.h}`} role="radiogroup" aria-label="Wall that moves">
      <defs>
        <pattern id="wp-hatch" width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1={0} y1={0} x2={0} y2={6} stroke={TEAL} strokeOpacity={0.35} strokeWidth={2.5} />
        </pattern>
      </defs>
      <rect x={m.box.x} y={m.box.y} width={m.box.w} height={m.box.h} fill={input.fill} />
      {m.bands.map((b) => (
        <rect key={b.key} x={b.x} y={b.y} width={b.w} height={b.h} fill={b.hatched ? "url(#wp-hatch)" : "#F4F5F7"} data-band={b.key} />
      ))}
      {m.zones.map((z) => (
        <g
          key={z.key}
          className={cx("group/zone outline-none", z.on ? "cursor-default" : "cursor-pointer")}
          role="radio"
          tabIndex={0}
          aria-checked={z.on}
          aria-label={`${WALL_NAMES[z.key]} wall`}
          data-wall={z.key}
          onClick={() => !z.on && onPick(z.key)}
          onKeyDown={(e) => {
            if (e.key !== " " && e.key !== "Enter") return;
            e.preventDefault();
            if (!z.on) onPick(z.key);
          }}
        >
          <title>{z.on ? `${WALL_NAMES[z.key]} wall moves` : `Move the ${WALL_NAMES[z.key].toLowerCase()} wall instead`}</title>
          <polygon
            className={cx(
              "group-focus-visible/zone:stroke-accent-ink group-focus-visible/zone:stroke-[2.5]",
              z.on ? "fill-accent [fill-opacity:.9]" : "fill-white [fill-opacity:.55] group-hover/zone:fill-accent group-hover/zone:[fill-opacity:.35]",
            )}
            points={z.points.map((p) => p.join(",")).join(" ")}
            stroke="#fff"
            strokeWidth={1.5}
          />
          <path className={z.on ? "stroke-white" : "stroke-muted2"} d={z.chevron} fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      ))}
      {m.walls.map((w) => (
        <line
          key={w.key}
          x1={w.x1}
          y1={w.y1}
          x2={w.x2}
          y2={w.y2}
          stroke={w.state === "moving" ? TEAL : INK}
          strokeWidth={STROKE[w.state]}
          strokeLinecap="square"
          pointerEvents="none"
          data-wall={w.key}
          data-state={w.state}
        />
      ))}
    </svg>
  );
}
