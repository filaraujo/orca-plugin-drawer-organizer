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

/** Provider logos for the icon buttons; a provider without one shows its name. */
const PROVIDER_LOGOS: Record<string, string> = {
  google: `<svg width="24" height="24" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>`,
  github: `<svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true"><path fill="#15191E" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>`,
};

/** The app's tokens and components (`src/app/index.html`), cut down to what these pages use. */
const STYLE = `
  :root { --ground:#F4F5F7; --panel:#fff; --ink:#15191E; --ink2:#2A3038; --muted:#5B6470; --muted2:#4A525D; --line:#E3E6EA; --line2:#D5DAE0; --accent:#0B7A70; --accent-ink:#0B5E56; --accent-bg:#EAF5F3; --warn:#C2410C; --warn-ink:#9A3412; --warn-bg:#FFF1EA; --soft:#F1F3F5; --soft-hover:#EBEEF1; color-scheme:light; }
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
      const logo = PROVIDER_LOGOS[p.id];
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
