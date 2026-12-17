export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** A small server page: the privacy policy and the sign-in steps outside the app. `body` is HTML. */
export function page(title: string, body: string, status = 200, headers: HeadersInit = {}): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Drawer Organizer</title>
<style>
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.5; }
  body { max-width: 40rem; margin: 3rem auto; padding: 0 1rem; }
  h1 { font-size: 1.5rem; }
  code.handoff { font-size: 1.5rem; letter-spacing: 0.2em; }
  button { font: inherit; padding: 0.5rem 1rem; }
  .choice { display: flex; flex-wrap: wrap; gap: 0.75rem; }
  .choice button { flex: 1 1 12rem; font-weight: 600; }
  .warning { border-left: 4px solid light-dark(#b3261e, #ff8a80); padding: 0.25rem 0 0.25rem 0.75rem; }
  input.code { font: inherit; font-size: 1.5rem; letter-spacing: 0.2em; text-transform: uppercase; width: 10ch; padding: 0.25rem 0.5rem; }
  .error { color: light-dark(#b3261e, #ff8a80); }
</style>
</head>
<body>
<h1>${escapeHtml(title)}</h1>
${body}
</body>
</html>
`;
  const h = new Headers(headers);
  h.set("Content-Type", "text/html; charset=utf-8");
  h.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  h.set("Cache-Control", "no-store");
  return new Response(html, { status, headers: h });
}

/**
 * `/link`: where the person types the code Orca's tab shows. `typed` refills the field after a
 * wrong code; `error` says what went wrong.
 */
export function linkPage(typed = "", error = "", status = 200): Response {
  return page(
    "Sign in to OrcaSlicer",
    `<p>Enter the code that OrcaSlicer's Drawer Organizer tab shows.</p>
${error ? `<p class="error" role="alert">${escapeHtml(error)}</p>` : ""}
<form method="get" action="/link">
  <p><input class="code" name="code" value="${escapeHtml(typed)}" maxlength="16" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Code" required autofocus></p>
  <p><button type="submit">Continue</button></p>
</form>
<p>No code? Open Drawer Organizer in OrcaSlicer and choose Sign in.</p>`,
    status,
  );
}

/** After a good code: the providers to sign in with, each carrying the handoff on to its start. */
export function linkProvidersPage(handoffId: string, providers: { id: string; name: string }[]): Response {
  const items = providers
    .map((p) => `<li><a href="/auth/${p.id}/start?handoff=${encodeURIComponent(handoffId)}">Continue with ${escapeHtml(p.name)}</a></li>`)
    .join("\n");
  return page(
    "Sign in to OrcaSlicer",
    `<p>Choose how to sign in. Then check the code once more before OrcaSlicer signs in.</p>
<ul>
${items}
</ul>
<p>We store your email, name and designs. <a href="/privacy">Privacy</a></p>`,
  );
}

/** "less than a minute", "1 minute", "4 minutes". */
function minutesAgo(ms: number): string {
  const m = Math.floor(ms / 60_000);
  return m < 1 ? "less than a minute ago" : m === 1 ? "1 minute ago" : `${m} minutes ago`;
}

/**
 * After the provider, in the browser that signed in: whether to sign Orca's tab in. It warns against a
 * link someone else sent (they'd get the session), and Cancel weighs the same as Confirm.
 */
export function confirmHandoffPage(o: { handoffId: string; email: string; code: string; startedAgoMs: number }): Response {
  return page(
    "Finish signing in to OrcaSlicer",
    `<p>Sign in to Drawer Organizer in OrcaSlicer as <strong>${escapeHtml(o.email)}</strong>?</p>
<p class="warning" role="alert"><strong>Only continue if you started this sign-in in OrcaSlicer on your own computer, just now. If someone sent you this link or code, cancel.</strong></p>
<p>This sign-in started ${minutesAgo(o.startedAgoMs)}. Check that OrcaSlicer's tab shows this code:</p>
<p><code class="handoff">${escapeHtml(o.code)}</code></p>
<form method="post" action="/auth/handoff/confirm" class="choice">
  <input type="hidden" name="id" value="${escapeHtml(o.handoffId)}">
  <button type="submit" class="choice-button" formaction="/auth/handoff/cancel">Cancel</button>
  <button type="submit" class="choice-button">Sign in to OrcaSlicer</button>
</form>`,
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
<p><a href="/">Back to Drawer Organizer</a></p>`,
  );
}
