import { PROVIDER_LOGOS } from "../app/providerLogos.js";
import TOKENS from "../app/tokens.css?raw";

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** The mark beside the app's name in the header: a drawer split into compartments. */
const MARK = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 11h18M10 4v7M14 11v9"/></svg>`;

/** The round badge on a result page. */
const ICONS = {
  ok: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>`,
  cancel: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg>`,
  fail: `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 6.5v7M12 17.5v.01"/></svg>`,
};

const ALERT = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 2.5 20h19L12 3.5Z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>`;


/** The app's tokens (`src/app/tokens.css`), then its components cut down to what these pages use. */
const STYLE = `
  ${TOKENS}
  * { box-sizing:border-box; }
  body { margin:0; min-height:100vh; display:flex; flex-direction:column; font:14px/1.5 Inter, system-ui, "Segoe UI", sans-serif; color:var(--ink); background:var(--ground); }
  button, input { font:inherit; color:var(--ink); }
  a { color:var(--accent); }
  a:hover { color:#075E56; }
  :focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
  header { display:flex; align-items:center; gap:10px; height:56px; padding:0 28px; background:#fff; border-bottom:1px solid var(--line); }
  header svg { color:var(--accent); }
  header .app { font-size:16px; font-weight:700; }
  header .for { margin-left:auto; font-size:13px; color:var(--muted); }
  main { flex:1; display:flex; justify-content:center; align-items:flex-start; padding:72px 16px 48px; }
  footer { padding:20px 28px; font-size:13px; color:var(--muted); text-align:center; }
  .card { width:100%; max-width:400px; display:flex; flex-direction:column; gap:16px; padding:24px; background:var(--panel); border:1px solid var(--line); border-radius:14px; box-shadow:0 1px 4px rgba(20,25,30,.08); }
  .card.wide { max-width:680px; gap:12px; padding:32px; color:var(--ink2); line-height:1.6; }
  .card.result { align-items:center; gap:14px; padding:32px 24px 28px; text-align:center; }
  .card p { margin:0; }
  h1 { margin:0; font-size:20px; font-weight:600; line-height:1.3; color:var(--ink); }
  .wide h1 { margin-bottom:4px; font-size:24px; }
  h2 { margin:16px 0 0; font-size:16px; font-weight:600; color:var(--ink); }
  ul { margin:0; padding-left:20px; display:flex; flex-direction:column; gap:6px; }
  .step { font-size:13px; font-weight:500; color:var(--accent-ink); }
  .lead { color:var(--muted2); }
  .s13 { font-size:13px; color:var(--muted2); }
  .badge { display:flex; align-items:center; justify-content:center; width:48px; height:48px; border-radius:50%; background:var(--soft); color:var(--muted2); }
  .badge.ok { background:var(--accent-bg); color:var(--accent); }
  .badge.fail { background:var(--warn-bg); color:var(--warn); }
  form { margin:0; display:flex; flex-direction:column; gap:12px; }
  label { font-size:13px; font-weight:500; color:var(--ink2); }
  input.code { height:60px; margin-top:-4px; padding:0 16px; border:1px solid var(--line2); border-radius:9px; background:#fff; font:600 26px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing:.18em; text-transform:uppercase; text-align:center; }
  input.code:focus { outline:none; border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-bg); }
  input.code[aria-invalid="true"] { border-color:var(--warn); }
  input.code[aria-invalid="true"]:focus { box-shadow:0 0 0 3px var(--warn-bg); }
  .btn { display:flex; align-items:center; justify-content:center; height:44px; padding:0 14px; border:0; border-radius:7px; background:var(--soft); color:var(--ink); font-size:14px; font-weight:500; text-decoration:none; cursor:pointer; }
  .btn:hover { background:var(--soft-hover); color:var(--ink); }
  .btn.pri { border-radius:8px; background:var(--accent); color:#fff; font-size:15px; }
  .btn.pri:hover { background:var(--accent-ink); color:#fff; }
  .card.result .btn { align-self:stretch; margin-top:6px; }
  .provs { display:flex; gap:8px; }
  .provs .btn { flex:1 1 0; height:52px; border-radius:9px; }
  .choice { flex-direction:row; flex-wrap:wrap; gap:8px; margin-top:4px; }
  .choice .btn { flex:1 1 140px; font-weight:600; }
  .alert { display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border-radius:7px; background:var(--warn-bg); box-shadow:inset 0 0 0 1px var(--warn); color:var(--warn-ink); font-size:13px; font-weight:500; }
  .alert svg { flex:none; margin-top:2px; }
  .handoff { display:block; padding:14px 0; border-radius:9px; background:var(--soft); text-align:center; font:600 30px ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing:.18em; }
  .rule { padding-top:12px; border-top:1px solid var(--line); }
  @media (max-width:480px) { header { padding:0 16px; } main { padding-top:32px; } .card.wide { padding:24px; } }
`;

export interface PageOptions {
  status?: number;
  headers?: HeadersInit;
  /** "Step 2 of 3" above the title, on the sign-in steps. */
  step?: number;
  /** A result page: the title and message centred under a round badge. */
  icon?: keyof typeof ICONS;
  /** A reading page, such as the privacy policy: a wider card. */
  wide?: boolean;
}

/** A small server page: the privacy policy and the sign-in steps outside the app. `body` is HTML. */
export function page(title: string, body: string, o: PageOptions = {}): Response {
  const kind = o.wide ? "card wide" : o.icon ? "card result" : "card";
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Drawer Organizer</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>${STYLE}</style>
</head>
<body>
<header>${MARK}<span class="app">Drawer Organizer</span><span class="for">for OrcaSlicer</span></header>
<main>
<section class="${kind}">
${o.icon ? `<span class="badge ${o.icon}">${ICONS[o.icon]}</span>` : ""}${o.step ? `<p class="step">Step ${o.step} of 3</p>` : ""}
<h1>${escapeHtml(title)}</h1>
${body}
</section>
</main>
${o.wide ? "" : `<footer><a href="/privacy">Privacy</a></footer>`}
</body>
</html>
`;
  const h = new Headers(o.headers);
  h.set("Content-Type", "text/html; charset=utf-8");
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  h.set("Cache-Control", "no-store");
  return new Response(html, { status: o.status ?? 200, headers: h });
}

/** A sign-in outcome: a badge, one line, and optionally a way back. */
export function resultPage(title: string, message: string, icon: keyof typeof ICONS, o: Omit<PageOptions, "icon"> = {}): Response {
  const back = icon === "fail" ? `\n<a class="btn" href="/">Back to Drawer Organizer</a>` : "";
  return page(title, `<p class="lead">${escapeHtml(message)}</p>${back}`, { ...o, icon });
}

/**
 * `/link`: where the person types the code Orca's tab shows. `typed` refills the field after a
 * wrong code; `error` says what went wrong.
 */
export function linkPage(typed = "", error = "", status = 200): Response {
  return page(
    "Sign in to OrcaSlicer",
    `<p class="lead">Enter the code shown in OrcaSlicer.</p>
${error ? `<p class="alert" role="alert">${ALERT}<span>${escapeHtml(error)}</span></p>` : ""}
<form method="get" action="/link">
  <label for="code">Code</label>
  <input id="code" class="code" name="code" value="${escapeHtml(typed)}" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" required autofocus${error ? ' aria-invalid="true"' : ""}>
  <button type="submit" class="btn pri">Continue</button>
</form>
<p class="s13">No code? Choose <strong>Sign in</strong> in OrcaSlicer.</p>`,
    { status, step: 1 },
  );
}

/** After a good code: the providers to sign in with, each carrying the handoff on to its start. */
export function linkProvidersPage(handoffId: string, providers: { id: string; name: string }[]): Response {
  const buttons = providers
    .map((p) => {
      const label = `Continue with ${escapeHtml(p.name)}`;
      const logo = (PROVIDER_LOGOS as Record<string, string | undefined>)[p.id];
      const inner = logo ?? escapeHtml(p.name);
      return `<a class="btn" href="/auth/${p.id}/start?handoff=${encodeURIComponent(handoffId)}"${logo ? ` aria-label="${label}" title="${label}"` : ""}>${inner}</a>`;
    })
    .join("\n");
  return page(
    "Sign in with",
    `<div class="provs">
${buttons}
</div>
<p class="s13 rule">We store your email, name and designs. <a href="/privacy">Privacy</a></p>`,
    { step: 2 },
  );
}

/**
 * After the provider, in the browser that signed in: whether to sign Orca's tab in. It warns against a
 * link someone else sent (they'd get the session), and Cancel weighs the same as Sign in.
 */
/** "less than a minute ago", "1 minute ago", "4 minutes ago". */
function minutesAgo(ms: number): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? "less than a minute ago" : m === 1 ? "1 minute ago" : `${m} minutes ago`;
}

export function confirmHandoffPage(o: { handoffId: string; email: string; code: string; startedAgoMs: number }): Response {
  return page(
    "Confirm sign-in",
    `<p class="lead">Signing in as <strong>${escapeHtml(o.email)}</strong></p>
<p class="alert" role="alert">${ALERT}<span>Only continue if you just started this in OrcaSlicer. Got this link from someone else? Cancel.</span></p>
<p class="s13">This sign-in started ${minutesAgo(o.startedAgoMs)}. OrcaSlicer should show this code:</p>
<code class="handoff">${escapeHtml(o.code)}</code>
<form method="post" action="/auth/handoff/confirm" class="choice">
  <input type="hidden" name="id" value="${escapeHtml(o.handoffId)}">
  <button type="submit" class="btn" formaction="/auth/handoff/cancel">Cancel</button>
  <button type="submit" class="btn">Sign in</button>
</form>`,
    { step: 3 },
  );
}

export function privacyPage(): Response {
  return page(
    "Privacy",
    `<p>Drawer Organizer works without an account: your designs and settings stay on your computer, in OrcaSlicer's plugin folder or in your browser.</p>
<h2>If you sign in</h2>
<p>Signing in with Google or GitHub creates an account. For it we store:</p>
<ul>
  <li>your email address and name, as the provider gives them;</li>
  <li>your profile picture's address, as the provider you last signed in with gives it, to show it on your account button. The picture itself stays with the provider;</li>
  <li>the id each provider uses for your account there, to recognise you the next time;</li>
  <li>the designs you save while signed in, so they reach your other computers;</li>
  <li>a session for each browser or OrcaSlicer you sign in on, so you stay signed in for 90 days after you last used the app. Your browser keeps it as one cookie. With each session we store a short name for the device, such as "Chrome on Windows" or "OrcaSlicer on macOS", and when it was created and last used, so you can tell your sign-ins apart.</li>
</ul>
<p>We don't get your password, and we ask the provider for nothing more than your email address, name and profile picture.</p>
<p>When a sign-in code typed at /link is wrong, we keep your IP address for 10 minutes, to stop codes being guessed.</p>
<h2>Where</h2>
<p>Your account and designs are stored with Cloudflare, which runs this site (Cloudflare Workers and Cloudflare D1).</p>
<h2>Sharing</h2>
<p>Your account and designs are not shared with anyone, and not sold.</p>
<p>The app counts how it is used (designs created, exports, guide pages read) through Google Analytics. Those counts never include your account, your email or anything you type.</p>
<h2>Signing out</h2>
<p>Signing out ends the session on that computer.</p>
<p class="rule"><a href="/">Back to Drawer Organizer</a></p>`,
    { wide: true },
  );
}
