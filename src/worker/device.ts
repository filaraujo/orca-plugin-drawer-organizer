/** Where a session signed in: a browser, or Orca's tab through the code hand-off. */
export type SessionKind = "browser" | "orca";

/** Checked in order: Edge and Opera also say Chrome, and Chrome also says Safari. */
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, "Edge"],
  [/\b(OPR|Opera)\//, "Opera"],
  [/\b(Firefox|FxiOS)\//, "Firefox"],
  [/\b(Chrome|CriOS)\//, "Chrome"],
  [/\bVersion\/[\d.]+.*\bSafari\//, "Safari"],
];

/** Checked in order: iPhone says "like Mac OS X", and Android says Linux. */
const SYSTEMS: [RegExp, string][] = [
  [/\b(iPhone|iPad|iPod)\b/, "iOS"],
  [/\bAndroid\b/, "Android"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bWindows\b/, "Windows"],
  [/\bMac OS X\b|\bMacintosh\b/, "macOS"],
  [/\bLinux\b|\bX11\b/, "Linux"],
];

const first = (ua: string, list: [RegExp, string][]) => list.find(([re]) => re.test(ua))?.[1];

/**
 * A short device name from a User-Agent, such as "Chrome on Windows" or "OrcaSlicer on macOS". Orca's
 * tab is an embedded browser that doesn't name Orca, so `kind` decides the app; the User-Agent only
 * gives the system. Only this name is stored, never the User-Agent.
 */
export function deviceLabel(userAgent: string | null, kind: SessionKind): string {
  const ua = userAgent ?? "";
  const app = kind === "orca" ? "OrcaSlicer" : (first(ua, BROWSERS) ?? "Browser");
  const system = first(ua, SYSTEMS);
  return system ? `${app} on ${system}` : app;
}
