-- Accounts (#321): users, the provider identities linked to them, sessions,
-- and the one-time handoffs that carry a sign-in from the system browser
-- back to Orca's tab. Times are milliseconds since the epoch.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  name TEXT,
  -- The https address of the picture the provider last signed in with gave.
  picture_url TEXT,
  created_at INTEGER NOT NULL
);

-- One row per provider account. A sign-in with a new identity joins the user
-- that already has an identity with the same verified email.
CREATE TABLE identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  email_verified INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX identities_user ON identities(user_id);
CREATE INDEX identities_verified_email ON identities(email) WHERE email_verified = 1;

-- The cookie holds the token; only its SHA-256 is stored. id is a separate
-- random id that names the session without giving its token away. label is a
-- short device name made from the User-Agent at sign-in ("Chrome on Windows");
-- the User-Agent itself isn't kept. kind is orca for a session from the code
-- hand-off. last_used_at moves when the session renews, at most once a day.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('browser', 'orca')),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE INDEX sessions_expiry ON sessions(expires_at);

-- The person types code at /link in their browser, which finds the handoff
-- and carries its id through the provider. The tab polls with the secret,
-- which never leaves it. confirm_hash ties the confirmation to the browser
-- that signed in. Expired rows are deleted before each new one, so a code is
-- unique among the handoffs still open.
CREATE TABLE handoffs (
  id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  code TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  confirm_hash TEXT,
  confirmed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX handoffs_expiry ON handoffs(expires_at);
CREATE UNIQUE INDEX handoffs_code ON handoffs(code);

-- Wrong codes typed at /link, per IP: a fixed window of LINK_WINDOW_MS that
-- allows LINK_TRIES (src/worker/store.ts).
CREATE TABLE link_attempts (
  ip TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  failures INTEGER NOT NULL
);
