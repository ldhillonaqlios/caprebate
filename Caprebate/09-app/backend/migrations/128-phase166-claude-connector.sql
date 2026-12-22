-- ===========================================================================
-- 128 — THE CLAUDE CONNECTOR: WHO MAY CONNECT, AND THEIR KEYS          Phase 166, 22 December 2026
--
-- A member of staff connects their own Claude to Cap Rebate, read only. Four tables, all the core's, because they are
-- a way of signing in (src/core/connector-keys.ts):
--   connector_people   who may connect at all. Nobody, until the person who runs the logins says so, one by one.
--   connector_grants   one connection a person allowed: from when, until when, and why it ended.
--   connector_codes    the single-use code between pressing Allow and Claude collecting its keys. Five minutes.
--   connector_keys     the keys Claude holds: ACCESS (an hour) and RENEW (used once, for a new pair).
-- A code or a key is kept as a hash only, as a session's is: this database cannot give one away.
-- (127 is Phase 165's, the super admin mark.)
-- ===========================================================================

CREATE TABLE connector_people (
  user_id     TEXT PRIMARY KEY REFERENCES users(id),
  allowed_by  TEXT NOT NULL REFERENCES users(id),
  allowed_at  TEXT NOT NULL
) STRICT;

CREATE TABLE connector_grants (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  -- The role the person had when they pressed Allow. A different role now means the grant is no longer good.
  role          TEXT NOT NULL,
  created_at    TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  last_used_at  TEXT,
  ended_at      TEXT,
  ended_reason  TEXT,
  CHECK ((ended_at IS NULL) = (ended_reason IS NULL))
) STRICT;

CREATE INDEX connector_grants_by_user ON connector_grants (user_id);

CREATE TABLE connector_codes (
  code_hash     TEXT PRIMARY KEY,
  grant_id      TEXT NOT NULL REFERENCES connector_grants(id),
  challenge     TEXT NOT NULL CHECK (length(challenge) = 43),
  redirect_uri  TEXT NOT NULL,
  expires_at    TEXT NOT NULL,
  used_at       TEXT
) STRICT;

CREATE TABLE connector_keys (
  key_hash    TEXT PRIMARY KEY,
  grant_id    TEXT NOT NULL REFERENCES connector_grants(id),
  kind        TEXT NOT NULL CHECK (kind IN ('ACCESS', 'RENEW')),
  expires_at  TEXT NOT NULL,
  used_at     TEXT
) STRICT;

CREATE INDEX connector_keys_by_grant ON connector_keys (grant_id);
