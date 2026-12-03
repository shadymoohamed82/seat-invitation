-- 001-host-accounts.sql — host accounts + sessions (proposal 2, option A).
--
-- ADDITIVE ONLY: no existing row is modified and no existing table is
-- dropped or rebuilt. A host with only a secret link or recovery code
-- keeps working exactly as before; claiming an event into an account
-- is a host-initiated action (POST /api/events/[id]/claim) that sets
-- events.owner_account_id after proving the secret link or recovery
-- code. Legacy events stay NULL until claimed — NULL means
-- "secret-link owned", never "public". The demo event is never owned.
--
-- host_accounts: one row per host. Email is stored NORMALISED
-- (trimmed, lower-cased) so the UNIQUE constraint is effectively
-- case-insensitive; password_hash is scrypt (see src/lib/host-accounts.ts),
-- never plaintext. reset_code_hash is the no-email password-reset
-- bridge: a 12-character code shown ONCE at registration, hashed like
-- the event recovery code. There is no email sending in this product
-- (automatic sending is out of scope), so email verification / email
-- reset is impossible — the reset code is documented as the weaker
-- bridge, and using it revokes every session.
--
-- host_sessions: one row per signed-in device. Only SHA-256 hashes of
-- the opaque session token and the CSRF token are stored — a leaked
-- database backup hands out no sessions. expires_at is 30 days from
-- creation, sliding (extended on verify while more than 7 days
-- remain); last_seen_at is the last verify that extended it.
-- device_label is free text from the client ("Chrome on Windows"),
-- shown in the session list so the host can tell devices apart.
--
-- events.owner_account_id: NULL until claimed. A claimed event keeps
-- its secret link, recovery code and deputy working — claiming does
-- NOT retire them (additive by design).
CREATE TABLE IF NOT EXISTS host_accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  reset_code_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS host_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  device_label TEXT
);
CREATE INDEX IF NOT EXISTS idx_host_sessions_account ON host_sessions(account_id);
ALTER TABLE events ADD COLUMN owner_account_id TEXT REFERENCES host_accounts(id);
