-- 052-guest-credential-derivation.sql — guest token/entry-code at
-- rest, phase 1 (expand). See docs/adr-guest-credential-derivation.md.
--
-- New/rotated guests store NO usable credential: token/entry_code
-- stay NULL and the credential is re-derived server-side from
-- (guest id, version counter, operator pepper in env). The lookup
-- columns are token_hash = SHA-256(token) and entry_code_hash =
-- HMAC-SHA256(pepper, code); pepper_id names the minting pepper
-- version, entry_code_prefix is the non-secret event-initials
-- prefix (stored so an event rename never changes a live code).
--
-- Legacy rows keep their plaintext token/entry_code in this phase:
-- existing links/codes must keep working before the operator sets
-- GUEST_TOKEN_PEPPER in production. Hashes backfill lazily on
-- verify and via scripts/backfill-guest-credentials.ts. Clearing /
-- dropping the plaintext columns is the named phase-2 contract,
-- after pepper + backfill are proven in production — never in the
-- same deploy that introduces derivation.
ALTER TABLE guests ADD COLUMN token_hash TEXT;
ALTER TABLE guests ADD COLUMN entry_code_hash TEXT;
ALTER TABLE guests ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN code_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN pepper_id TEXT;
ALTER TABLE guests ADD COLUMN entry_code_prefix TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_guests_token_hash ON guests(token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS uq_guests_entry_code_hash ON guests(entry_code_hash);
