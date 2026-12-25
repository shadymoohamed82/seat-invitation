-- 053-guest-import-operation.sql — guest import idempotency (Design46).
--
-- A save whose response arrives malformed reads as failure in
-- GuestManager (Design45) and the host retries — without an
-- operation id that retry duplicated every guest the first request
-- had already committed. The client now sends one operationId per
-- submitted payload (retry of the same payload reuses it, an edit
-- mints a new one); the route derives a per-row key
-- sha256(event + account-scope + operationId + submitted index) and
-- stores ONLY that hash here, on the guest row it created — the
-- walkin_operation_id precedent (032), its own column so door
-- lookups never meet an import key. A retry finds its rows by key
-- inside the import transaction (advisory-locked per operation on
-- Postgres, BEGIN IMMEDIATE on SQLite) and replays the original
-- outcome; the same operationId with different rows is a 409.
-- No PII, no account id, no raw operation id stored; the key dies
-- with the guest row (erasure/backup classification rides guests).
-- Additive only, same statements on SQLite + Postgres.
ALTER TABLE guests ADD COLUMN import_operation_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_guests_import_op ON guests(import_operation_key);
