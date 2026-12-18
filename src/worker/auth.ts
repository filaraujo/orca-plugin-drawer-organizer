import { generateCodeVerifier, generateState } from "arctic";
import { deviceLabel, type SessionKind } from "./device.js";
import type { OAuthProvider } from "./oauth.js";
import { confirmHandoffPage, linkPage, linkProvidersPage, privacyPage, resultPage } from "./pages.js";
import {
  bindHandoff,
  cancelHandoff,
  claimHandoff,
  confirmHandoff,
  createHandoff,
  createSession,
  deleteOtherSessions,
  deleteSession,
  deleteUserSession,
  getAccount,
  handoffByCode,
  handoffIsOpen,
  isProvider,
  linkBlocked,
  listSessions,
  PROVIDERS,
  readSession,
  recordLinkFailure,
  resolveUser,
  SESSION_MS,
  sessionIdOf,
  type D1Database,
  type Provider,
} from "./store.js";

export interface AuthDeps {
  db: D1Database;
  providers: Partial<Record<Provider, OAuthProvider>>;
  now?: () => number;
}

const PROVIDER_NAMES: Record<Provider, string> = { google: "Google", github: "GitHub", microsoft: "Microsoft" };
const OAUTH_COOKIE = "oauth";
const CONFIRM_COOKIE = "handoff_confirm";
const OAUTH_MS = 10 * 60_000;

interface OAuthState {
  state: string;
  verifier: string;
  provider: Provider;
  handoff?: string;
  returnTo?: string;
}

function cookies(request: Request): Map<string, string> {
  const out = new Map<string, string>();
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
  }
  return out;
}

const secure = (url: URL) => url.protocol === "https:";
/** `__Host-` pins the cookie to this origin over https; plain http (local dev) can't use the prefix. */
const sessionCookieName = (url: URL) => (secure(url) ? "__Host-session" : "session");

function setCookie(url: URL, name: string, value: string, maxAgeMs: number, path = "/"): string {
  const parts = [`${name}=${value}`, `Path=${path}`, `Max-Age=${Math.floor(maxAgeMs / 1000)}`, "HttpOnly", "SameSite=Lax"];
  if (secure(url)) parts.push("Secure");
  return parts.join("; ");
}

const json = (body: unknown, status = 200, headers: HeadersInit = {}) => {
  const h = new Headers(headers);
  h.set("Content-Type", "application/json");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers: h });
};

/** A same-site path to return to after sign-in; anything else returns Home. */
function safeReturn(s: string | null | undefined): string {
  return s && s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
}

const errorPage = (message: string, status = 400) =>
  resultPage("Sign-in didn't work", message, "fail", { status });

/** The signed-in user behind a request's session cookie, or null. Only `/api/me` sends the renewed cookie. */
export async function sessionUser(request: Request, db: D1Database, now: number): Promise<string | null> {
  const token = cookies(request).get(sessionCookieName(new URL(request.url)));
  return token ? ((await readSession(db, token, now))?.userId ?? null) : null;
}

/**
 * The account routes: `/auth/*`, `/api/me`, `/link` and `/privacy`. Returns null for any other path,
 * which the Worker serves from the app's static assets.
 */
export async function handleAuth(request: Request, deps: AuthDeps): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const now = (deps.now ?? Date.now)();
  const { db } = deps;
  const method = request.method;

  if (path === "/privacy" && (method === "GET" || method === "HEAD")) return privacyPage();
  if (path === "/link" && (method === "GET" || method === "HEAD")) return link(request, url, deps, now);
  const sessionsPath = path === "/api/sessions" || path.startsWith("/api/sessions/");
  if (!path.startsWith("/auth/") && path !== "/api/me" && !sessionsPath) return null;

  if (method !== "GET" && method !== "HEAD" && request.headers.get("Origin") !== url.origin) {
    return json({ error: "cross-origin request" }, 403);
  }

  if (path === "/api/me" && method === "GET") {
    const name = sessionCookieName(url);
    const token = cookies(request).get(name);
    const session = token ? await readSession(db, token, now) : null;
    const account = session ? await getAccount(db, session.userId) : null;
    if (!account) return json({ account: null }, 401);
    const headers: HeadersInit = session!.renewed ? { "Set-Cookie": setCookie(url, name, token!, SESSION_MS) } : {};
    return json({ account }, 200, headers);
  }

  if (sessionsPath) return sessions(request, url, path, method, db, now);

  if (path === "/auth/providers" && method === "GET") {
    return json({ providers: Object.keys(deps.providers) });
  }

  if (path === "/auth/signout" && method === "POST") {
    const name = sessionCookieName(url);
    const token = cookies(request).get(name);
    if (token) await deleteSession(db, token);
    return new Response(null, { status: 204, headers: { "Set-Cookie": setCookie(url, name, "", 0) } });
  }

  if (path === "/auth/handoff" && method === "POST") {
    const h = await createHandoff(db, now);
    return json(h);
  }

  if (path === "/auth/handoff/poll" && method === "POST") {
    const body = (await request.json().catch(() => null)) as { id?: unknown; secret?: unknown } | null;
    if (typeof body?.id !== "string" || typeof body.secret !== "string") return json({ error: "bad request" }, 400);
    const result = await claimHandoff(db, body.id, body.secret, now);
    if (result.status === "gone") return json({ status: "gone" }, 410);
    if (result.status === "pending") return json({ status: "pending" }, 202);
    const token = await createSession(db, result.userId, device(request, "orca"), now);
    return json({ status: "ready", account: await getAccount(db, result.userId) }, 200, {
      "Set-Cookie": setCookie(url, sessionCookieName(url), token, SESSION_MS),
    });
  }

  if (path === "/auth/handoff/confirm" && method === "POST") {
    const form = await request.formData().catch(() => null);
    const id = form?.get("id");
    const token = cookies(request).get(CONFIRM_COOKIE);
    const ok = typeof id === "string" && !!token && (await confirmHandoff(db, id, token, now));
    if (!ok) return errorPage("This sign-in expired. Start again in OrcaSlicer.", 410);
    return resultPage("You're signed in", "You can close this page and go back to OrcaSlicer.", "ok", {
      headers: { "Set-Cookie": setCookie(url, CONFIRM_COOKIE, "", 0, "/auth/handoff") },
    });
  }

  if (path === "/auth/handoff/cancel" && method === "POST") {
    const form = await request.formData().catch(() => null);
    const id = form?.get("id");
    const token = cookies(request).get(CONFIRM_COOKIE);
    const ok = typeof id === "string" && !!token && (await cancelHandoff(db, id, token, now));
    if (!ok) return errorPage("This sign-in expired. Start again in OrcaSlicer.", 410);
    return resultPage("Sign-in cancelled", "You can close this page.", "cancel", {
      headers: { "Set-Cookie": setCookie(url, CONFIRM_COOKIE, "", 0, "/auth/handoff") },
    });
  }

  const m = /^\/auth\/([a-z]+)\/(start|callback)$/.exec(path);
  if (m && method === "GET") {
    const [, name, step] = m;
    const provider = isProvider(name) ? deps.providers[name] : undefined;
    if (!isProvider(name) || !provider) return errorPage("That sign-in provider isn't available.", 404);
    return step === "start" ? start(url, name, provider, deps, now) : callback(request, url, name, provider, deps, now);
  }

  return json({ error: "not found" }, 404);
}

/**
 * `/api/sessions`: the signed-in user's devices. GET lists them, the caller's own marked `current`;
 * DELETE `/api/sessions/<id>` ends one of them; DELETE `/api/sessions` ends all but the caller's.
 */
async function sessions(request: Request, url: URL, path: string, method: string, db: D1Database, now: number): Promise<Response> {
  const name = sessionCookieName(url);
  const token = cookies(request).get(name);
  const session = token ? await readSession(db, token, now) : null;
  const currentId = session ? await sessionIdOf(db, token!) : null;
  if (!session || !currentId) return json({ error: "signed out" }, 401);
  const { userId } = session;

  if (path === "/api/sessions") {
    if (method === "GET") {
      const list = await listSessions(db, userId, now);
      return json({ sessions: list.map((s) => ({ ...s, current: s.id === currentId })) });
    }
    if (method === "DELETE") return json({ removed: await deleteOtherSessions(db, userId, currentId) });
    return json({ error: "method not allowed" }, 405);
  }

  const id = decodeURIComponent(path.slice("/api/sessions/".length));
  if (method !== "DELETE" || !id || id.includes("/")) return json({ error: "not found" }, 404);
  if (!(await deleteUserSession(db, userId, id))) return json({ error: "not found" }, 404);
  const headers: HeadersInit = id === currentId ? { "Set-Cookie": setCookie(url, name, "", 0) } : {};
  return new Response(null, { status: 204, headers });
}

/** `/link`: the code typed in, through the rate limit, to the providers that carry the handoff on. */
async function link(request: Request, url: URL, deps: AuthDeps, now: number): Promise<Response> {
  const typed = url.searchParams.get("code")?.trim() ?? "";
  if (!typed) return linkPage();
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  if (await linkBlocked(deps.db, ip, now)) {
    return linkPage(typed, "Too many wrong codes. Try again in 10 minutes.", 429);
  }
  const id = await handoffByCode(deps.db, typed, now);
  if (!id) {
    await recordLinkFailure(deps.db, ip, now);
    return linkPage(typed, "Wrong or expired code. Codes last 10 minutes.", 404);
  }
  const on = PROVIDERS.filter((p) => deps.providers[p]).map((p) => ({ id: p, name: PROVIDER_NAMES[p] }));
  return linkProvidersPage(id, on);
}

async function start(url: URL, name: Provider, provider: OAuthProvider, deps: AuthDeps, now: number): Promise<Response> {
  const handoff = url.searchParams.get("handoff") ?? undefined;
  if (handoff && !(await handoffIsOpen(deps.db, handoff, now))) {
    return errorPage("This sign-in expired. Start again in OrcaSlicer.", 410);
  }
  const s: OAuthState = {
    state: generateState(),
    verifier: generateCodeVerifier(),
    provider: name,
    handoff,
    returnTo: handoff ? undefined : safeReturn(url.searchParams.get("return")),
  };
  const value = encodeURIComponent(JSON.stringify(s));
  return new Response(null, {
    status: 302,
    headers: {
      Location: provider.authorizationURL(s.state, s.verifier).toString(),
      "Set-Cookie": setCookie(url, OAUTH_COOKIE, value, OAUTH_MS, "/auth"),
      "Cache-Control": "no-store",
    },
  });
}

async function callback(
  request: Request,
  url: URL,
  name: Provider,
  provider: OAuthProvider,
  deps: AuthDeps,
  now: number,
): Promise<Response> {
  const clearOAuth = setCookie(url, OAUTH_COOKIE, "", 0, "/auth");
  let s: OAuthState | null = null;
  try {
    s = JSON.parse(decodeURIComponent(cookies(request).get(OAUTH_COOKIE) ?? "")) as OAuthState;
  } catch {
    s = null;
  }
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!s || s.provider !== name || !state || state !== s.state || !code) {
    return withCookie(errorPage("The sign-in was cancelled or took too long. Try again."), clearOAuth);
  }

  let who;
  try {
    who = await provider.identify(code, s.verifier);
  } catch {
    return withCookie(errorPage(`${PROVIDER_NAMES[name]} didn't confirm the sign-in. Try again.`, 502), clearOAuth);
  }
  if (!who.email) {
    return withCookie(errorPage(`Your ${PROVIDER_NAMES[name]} account has no email address to sign in with.`), clearOAuth);
  }
  const userId = await resolveUser(deps.db, who, now);

  if (s.handoff) {
    const bound = await bindHandoff(deps.db, s.handoff, userId, now);
    if (!bound) return withCookie(errorPage("This sign-in expired. Start again in OrcaSlicer.", 410), clearOAuth);
    const res = confirmHandoffPage({ handoffId: s.handoff, email: who.email, code: bound.code, startedAgoMs: now - bound.startedAt });
    res.headers.append("Set-Cookie", clearOAuth);
    res.headers.append("Set-Cookie", setCookie(url, CONFIRM_COOKIE, bound.confirmToken, OAUTH_MS, "/auth/handoff"));
    return res;
  }

  const token = await createSession(deps.db, userId, device(request, "browser"), now);
  const headers = new Headers({ Location: safeReturn(s.returnTo), "Cache-Control": "no-store" });
  headers.append("Set-Cookie", clearOAuth);
  headers.append("Set-Cookie", setCookie(url, sessionCookieName(url), token, SESSION_MS));
  return new Response(null, { status: 302, headers });
}

const device = (request: Request, kind: SessionKind) => ({ label: deviceLabel(request.headers.get("User-Agent"), kind), kind });

function withCookie(res: Response, cookie: string): Response {
  res.headers.append("Set-Cookie", cookie);
  return res;
}
