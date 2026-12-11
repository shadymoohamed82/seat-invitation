-- 022-ai-create-keys.sql — idempotency keys for AI event creation
-- (Direction 3, event creation, D-EC10 / O-EC.2).
--
-- ADDITIVE ONLY: one new table, no row modified, no column added, no
-- backfill. One row per (account, idempotency key): the key is minted
-- server-side when a proposal is emitted and sent back on the single
-- confirm tap. A second confirm with the same key returns the
-- already-created event (200, same id) — exactly one event row.
--
-- Durability: the table lives in the same database every serverless
-- instance already shares (the rate-limit counters precedent) — never
-- an in-memory map. Account scoping is the PRIMARY KEY: a key from
-- another account is treated as missing (400), never followed.
-- event_id is NULL until the creation commits (a failed create rolls
-- the key claim back with it — the confirm route claims the key and
-- creates inside ONE transaction, so a retry after a failure is
-- possible). No FK on event_id (telemetry/audit precedent:
-- ai_requests / audit_log carry event_id with no FK; the key row
-- outlives nothing — it is the receipt for the creation).
-- No PII: the key is a random UUID, the account id is the session's
-- own id (never an email, never a secret). Retention: keys are
-- receipts, kept (they are what makes a double-tap safe forever).
CREATE TABLE IF NOT EXISTS ai_create_keys (
  account_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  event_id TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_ai_create_keys_event ON ai_create_keys(event_id);
