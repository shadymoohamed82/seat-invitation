-- 034-better-auth.sql — Better Auth staged build (Track B slice 4).
--
-- ADDITIVE ONLY. host_accounts.id stays the identity forever (design
-- slice D §2.1): Better Auth is mapped onto OUR tables — user ->
-- host_accounts, account -> account_identities — never a parallel
-- user table with new ids. Existing rows backfill email_verified to
-- false = unverified, the honest state (every legacy email is
-- unverified; §3 linking rules depend on it). No existing row is
-- modified except the credential-identity backfill below, which only
-- ADDS rows. Old code ignores every new column/table, so rollback =
-- flag off + leave tables dormant. No down-migration drops identity
-- or credential data, ever.
--
-- Provider tokens are NEVER stored (slice D §2.5): the token columns
-- exist only because Better Auth's account shape names them; hooks
-- in src/features/auth strip them to NULL on every write, test-pinned.
-- A DB leak must not hand out anyone's Google/Microsoft session.
ALTER TABLE host_accounts ADD COLUMN display_name TEXT;
ALTER TABLE host_accounts ADD COLUMN image_url TEXT;
ALTER TABLE host_accounts ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE host_accounts ADD COLUMN email_verified_at TEXT;
ALTER TABLE host_accounts ADD COLUMN email_verified_via TEXT;
ALTER TABLE host_accounts ADD COLUMN updated_at TEXT;

-- Credentials are rows, not columns (slice D §2.2). Federated identity
-- is keyed (provider, provider_subject) — never email. One identity
-- per provider per account in v1.
CREATE TABLE IF NOT EXISTS account_identities (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_subject TEXT NOT NULL,
  email_at_link TEXT,
  email_verified_at_link BOOLEAN,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at TEXT,
  refresh_token_expires_at TEXT,
  scope TEXT,
  password_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT,
  UNIQUE (provider, provider_subject),
  UNIQUE (account_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_account_identities_account ON account_identities(account_id);

-- Better Auth session/verification shapes. Opaque DB sessions kept
-- (JWT killed); cookie cache disabled in config so revocation is a
-- row delete that takes effect immediately.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_account ON auth_sessions(account_id);

CREATE TABLE IF NOT EXISTS auth_verifications (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_verifications_identifier ON auth_verifications(identifier);

-- Operator/host passkeys (public keys only). Empty in this slice:
-- enrolment lands after the custom domain (RP ID is permanent), but
-- the operator gate (≥2 enrolled before lock enforce) reads this
-- table from day one so it can never be silently satisfied.
CREATE TABLE IF NOT EXISTS auth_passkeys (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id) ON DELETE CASCADE,
  credential_id TEXT NOT NULL UNIQUE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  transports TEXT,
  device_label TEXT,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_passkeys_account ON auth_passkeys(account_id);

-- Credential backfill: every existing password account gains its
-- 'credential' identity row so Better Auth email+password finds it.
-- host_accounts.password_hash stays the source of truth (the custom
-- verifier reads it), so a legacy reset-code password change can
-- never desync sign-in. Idempotent: re-running inserts nothing.
INSERT INTO account_identities
  (id, account_id, provider, provider_subject, password_hash, created_at, updated_at)
SELECT 'cred-' || h.id, h.id, 'credential', h.id, h.password_hash, h.created_at, h.created_at
FROM host_accounts h
LEFT JOIN account_identities ai
  ON ai.account_id = h.id AND ai.provider = 'credential'
WHERE ai.id IS NULL;
