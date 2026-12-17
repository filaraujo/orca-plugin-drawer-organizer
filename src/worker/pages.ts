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

export function privacyPage(): Response {
  return page(
    "Privacy",
    `<p>Drawer Organizer works without an account: your designs and settings stay on your computer, in OrcaSlicer's plugin folder or in your browser.</p>
<h2>If you sign in</h2>
<p>Signing in with Google, GitHub or Microsoft creates an account. For it we store:</p>
<ul>
  <li>your email address and name, as the provider gives them;</li>
  <li>the id each provider uses for your account there, to recognise you the next time;</li>
  <li>the designs you save while signed in, so they reach your other computers;</li>
  <li>a session, so you stay signed in for 90 days after you last used the app. Your browser keeps it as one cookie.</li>
</ul>
<p>We don't get your password, and we ask the provider for nothing more than your email address and name.</p>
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
