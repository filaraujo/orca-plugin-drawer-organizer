import type { SessionKind } from "./device.js";

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<unknown[]>;
}

export const PROVIDERS = ["google", "github", "microsoft"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const isProvider = (s: string): s is Provider => (PROVIDERS as readonly string[]).includes(s);

const DAY = 86_400_000;
export const SESSION_MS = 90 * DAY;
export const RENEW_AFTER_MS = DAY;
export const HANDOFF_MS = 10 * 60_000;
/** Wrong codes one IP may type at /link per window. */
export const LINK_TRIES = 10;
export const LINK_WINDOW_MS = 10 * 60_000;

/** What a provider says about the person who signed in. */
export interface Identity {
  provider: Provider;
  subject: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  /** The provider's profile picture address, as it gave it. */
  picture: string | null;
}

export interface Account {
  id: string;
  email: string;
  name: string | null;
  picture: string | null;
  providers: Provider[];
}

/** How a session signed in, as `createSession` records it. */
export interface Device {
  label: string;
  kind: SessionKind;
}

/** A signed-in session as its user sees it: never its token. */
export interface SessionInfo extends Device {
  id: string;
  createdAt: number;
  lastUsedAt: number;
}

export function randomToken(bytes = 32): string {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
function shortCode(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map((x) => CODE_LETTERS[x % CODE_LETTERS.length]).join("");
}

/** `url` if it is an https address, else null: the page loads it as an image. */
function httpsUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** The user this identity signs in as: its own, else the one with the same verified email, else a new one. */
export async function resolveUser(db: D1Database, who: Identity, now: number): Promise<string> {
  const email = who.email.trim().toLowerCase();
  const picture = httpsUrl(who.picture);
  const known = await db
    .prepare("SELECT user_id FROM identities WHERE provider = ? AND subject = ?")
    .bind(who.provider, who.subject)
    .first<{ user_id: string }>();
  if (known) {
    await db.batch([
      db
        .prepare("UPDATE identities SET email = ?, email_verified = ? WHERE provider = ? AND subject = ?")
        .bind(email, who.emailVerified ? 1 : 0, who.provider, who.subject),
      db.prepare("UPDATE users SET picture_url = ? WHERE id = ?").bind(picture, known.user_id),
    ]);
    return known.user_id;
  }
  const linked = who.emailVerified
    ? await db
        .prepare("SELECT user_id FROM identities WHERE email = ? AND email_verified = 1 LIMIT 1")
        .bind(email)
        .first<{ user_id: string }>()
    : null;
  const userId = linked?.user_id ?? crypto.randomUUID();
  const addIdentity = db
    .prepare(
      "INSERT INTO identities (provider, subject, user_id, email, email_verified, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(who.provider, who.subject, userId, email, who.emailVerified ? 1 : 0, now);
  if (linked) {
    await db.batch([
      addIdentity,
      db.prepare("UPDATE users SET name = COALESCE(name, ?), picture_url = ? WHERE id = ?").bind(who.name, picture, userId),
    ]);
  } else {
    await db.batch([
      db
        .prepare("INSERT INTO users (id, email, name, picture_url, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(userId, email, who.name, picture, now),
      addIdentity,
    ]);
  }
  return userId;
}

export async function getAccount(db: D1Database, userId: string): Promise<Account | null> {
  const user = await db
    .prepare("SELECT id, email, name, picture_url AS picture FROM users WHERE id = ?")
    .bind(userId)
    .first<{ id: string; email: string; name: string | null; picture: string | null }>();
  if (!user) return null;
  const { results } = await db
    .prepare("SELECT DISTINCT provider FROM identities WHERE user_id = ? ORDER BY provider")
    .bind(userId)
    .all<{ provider: Provider }>();
  return { ...user, providers: results.map((r) => r.provider) };
}

export async function createSession(db: D1Database, userId: string, device: Device, now: number): Promise<string> {
  const token = randomToken();
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(now),
    db
      .prepare(
        "INSERT INTO sessions (token_hash, id, user_id, label, kind, created_at, last_used_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(await sha256(token), randomToken(16), userId, device.label, device.kind, now, now, now + SESSION_MS),
  ]);
  return token;
}

/** The session's user, renewing it to a full 90 days and marking it used, at most once a day. */
export async function readSession(
  db: D1Database,
  token: string,
  now: number,
): Promise<{ userId: string; renewed: boolean } | null> {
  const hash = await sha256(token);
  const row = await db
    .prepare("SELECT user_id, expires_at, last_used_at FROM sessions WHERE token_hash = ?")
    .bind(hash)
    .first<{ user_id: string; expires_at: number; last_used_at: number }>();
  if (!row) return null;
  if (row.expires_at <= now) {
    await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(hash).run();
    return null;
  }
  if (now - row.last_used_at < RENEW_AFTER_MS) return { userId: row.user_id, renewed: false };
  await db
    .prepare("UPDATE sessions SET expires_at = ?, last_used_at = ? WHERE token_hash = ?")
    .bind(now + SESSION_MS, now, hash)
    .run();
  return { userId: row.user_id, renewed: true };
}

export async function deleteSession(db: D1Database, token: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
}

/** The user's live sessions, most recently used first. */
export async function listSessions(db: D1Database, userId: string, now: number): Promise<SessionInfo[]> {
  const { results } = await db
    .prepare(
      "SELECT id, label, kind, created_at AS createdAt, last_used_at AS lastUsedAt FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_used_at DESC, created_at DESC",
    )
    .bind(userId, now)
    .all<SessionInfo>();
  return results;
}

/** Ends one of the user's sessions by its id; false when the user has no session with that id. */
export async function deleteUserSession(db: D1Database, userId: string, id: string): Promise<boolean> {
  const gone = await db.prepare("DELETE FROM sessions WHERE id = ? AND user_id = ? RETURNING id").bind(id, userId).first();
  return gone !== null;
}

/** The public id of the session behind a token, or null. */
export async function sessionIdOf(db: D1Database, token: string): Promise<string | null> {
  const row = await db
    .prepare("SELECT id FROM sessions WHERE token_hash = ?")
    .bind(await sha256(token))
    .first<{ id: string }>();
  return row?.id ?? null;
}

/** Ends every session of the user but `keepId`; how many ended. */
export async function deleteOtherSessions(db: D1Database, userId: string, keepId: string): Promise<number> {
  const { results } = await db
    .prepare("DELETE FROM sessions WHERE user_id = ? AND id != ? RETURNING id")
    .bind(userId, keepId)
    .all();
  return results.length;
}

export interface NewHandoff {
  id: string;
  secret: string;
  code: string;
  expiresAt: number;
}

/** A new handoff whose code no open handoff has: the unique index refuses a repeat, and it draws again. */
export async function createHandoff(db: D1Database, now: number): Promise<NewHandoff> {
  for (let attempt = 0; ; attempt++) {
    const h = { id: randomToken(16), secret: randomToken(), code: shortCode(), expiresAt: now + HANDOFF_MS };
    try {
      await db.batch([
        db.prepare("DELETE FROM handoffs WHERE expires_at <= ?").bind(now),
        db
          .prepare("INSERT INTO handoffs (id, secret_hash, code, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
          .bind(h.id, await sha256(h.secret), h.code, now, h.expiresAt),
      ]);
      return h;
    } catch (e) {
      if (attempt >= 4 || !/UNIQUE/i.test(String(e))) throw e;
    }
  }
}

/** What a person typed as a code, as stored: any case, spaces and dashes ignored. */
export const normalizeCode = (typed: string) => typed.replace(/[\s-]+/g, "").toUpperCase();

/** The open handoff no one has signed in to yet with this code, or null. */
export async function handoffByCode(db: D1Database, typed: string, now: number): Promise<string | null> {
  const code = normalizeCode(typed);
  if (!code) return null;
  const row = await db
    .prepare("SELECT id FROM handoffs WHERE code = ? AND expires_at > ? AND user_id IS NULL")
    .bind(code, now)
    .first<{ id: string }>();
  return row?.id ?? null;
}

/** Whether this IP has typed LINK_TRIES wrong codes in its current window. */
export async function linkBlocked(db: D1Database, ip: string, now: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT failures FROM link_attempts WHERE ip = ? AND window_start > ?")
    .bind(ip, now - LINK_WINDOW_MS)
    .first<{ failures: number }>();
  return !!row && row.failures >= LINK_TRIES;
}

/** Counts a wrong code against the IP; a window that has run out starts again. */
export async function recordLinkFailure(db: D1Database, ip: string, now: number): Promise<void> {
  const since = now - LINK_WINDOW_MS;
  await db.batch([
    db.prepare("DELETE FROM link_attempts WHERE window_start <= ?").bind(since),
    db
      .prepare(
        "INSERT INTO link_attempts (ip, window_start, failures) VALUES (?, ?, 1) ON CONFLICT (ip) DO UPDATE SET failures = failures + 1",
      )
      .bind(ip, now),
  ]);
}

interface HandoffRow {
  id: string;
  secret_hash: string;
  code: string;
  user_id: string | null;
  confirm_hash: string | null;
  confirmed: number;
  created_at: number;
  expires_at: number;
}

async function liveHandoff(db: D1Database, id: string, now: number): Promise<HandoffRow | null> {
  const row = await db.prepare("SELECT * FROM handoffs WHERE id = ?").bind(id).first<HandoffRow>();
  return row && row.expires_at > now ? row : null;
}

/** An open handoff no one has signed in to yet. */
export async function handoffIsOpen(db: D1Database, id: string, now: number): Promise<boolean> {
  const row = await liveHandoff(db, id, now);
  return !!row && row.user_id === null;
}

/** Binds the signed-in user to the handoff; returns the code to confirm, when the handoff started and the browser's confirm token. */
export async function bindHandoff(
  db: D1Database,
  id: string,
  userId: string,
  now: number,
): Promise<{ code: string; startedAt: number; confirmToken: string } | null> {
  const row = await liveHandoff(db, id, now);
  if (!row || row.user_id !== null) return null;
  const confirmToken = randomToken();
  const bound = await db
    .prepare("UPDATE handoffs SET user_id = ?, confirm_hash = ? WHERE id = ? AND user_id IS NULL RETURNING code")
    .bind(userId, await sha256(confirmToken), id)
    .first<{ code: string }>();
  return bound ? { code: bound.code, startedAt: row.created_at, confirmToken } : null;
}

/** Whether the confirm token is the one this live handoff gave the browser that signed in. */
async function heldBy(row: HandoffRow | null, confirmToken: string): Promise<boolean> {
  return !!row && row.confirm_hash !== null && row.confirm_hash === (await sha256(confirmToken));
}

export async function confirmHandoff(db: D1Database, id: string, confirmToken: string, now: number): Promise<boolean> {
  if (!(await heldBy(await liveHandoff(db, id, now), confirmToken))) return false;
  await db.prepare("UPDATE handoffs SET confirmed = 1 WHERE id = ?").bind(id).run();
  return true;
}

/** Deletes the handoff from the browser that signed in, so the tab's next poll finds it gone. */
export async function cancelHandoff(db: D1Database, id: string, confirmToken: string, now: number): Promise<boolean> {
  if (!(await heldBy(await liveHandoff(db, id, now), confirmToken))) return false;
  await db.prepare("DELETE FROM handoffs WHERE id = ?").bind(id).run();
  return true;
}

/** "pending" until confirmed in the browser; then the user, once: the handoff is gone after. */
export async function claimHandoff(
  db: D1Database,
  id: string,
  secret: string,
  now: number,
): Promise<{ status: "pending" } | { status: "gone" } | { status: "ready"; userId: string }> {
  const row = await liveHandoff(db, id, now);
  if (!row || row.secret_hash !== (await sha256(secret))) return { status: "gone" };
  if (!row.confirmed || row.user_id === null) return { status: "pending" };
  const claimed = await db
    .prepare("DELETE FROM handoffs WHERE id = ? AND confirmed = 1 RETURNING user_id")
    .bind(id)
    .first<{ user_id: string }>();
  return claimed ? { status: "ready", userId: claimed.user_id } : { status: "gone" };
}
