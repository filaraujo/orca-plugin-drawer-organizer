// Small text formatting shared by the screens.

/** "5 min ago", "2 h ago", "yesterday", "3 days ago", "last week", else a short date. */
export function relativeTime(ms: number, now = Date.now()): string {
  const min = (now - ms) / 60_000;
  if (min < 1) return "just now";
  if (min < 60) return `${Math.floor(min)} min ago`;
  const day = (t: number) => {
    const d = new Date(t);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  const days = day(now) - day(ms);
  if (days < 1) return `${Math.floor(min / 60)} h ago`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  if (days < 14) return "last week";
  return new Date(ms).toLocaleDateString([], { day: "numeric", month: "short" });
}

/** mm for display: at most one decimal, no trailing zero. */
export const mm = (v: number) => String(+v.toFixed(1));
