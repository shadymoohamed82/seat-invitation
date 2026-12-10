-- 021-ai-requests.sql — AI request telemetry, metadata only (Direction 3, stage 1).
--
-- ADDITIVE ONLY: one new table, no row modified, no column added, no backfill.
-- One row per AI request (draft / answer / refusal / error). NEVER logged here
-- (or anywhere): guest PII, full prompts, full model responses, tokens,
-- entry codes, PINs, secrets, host emails, message text the user typed,
-- draft text. scope_hash is SHA-256 of the scope id — it identifies the
-- scope for abuse investigation without storing the id in the clear.
-- No FK on event_id (telemetry outlives the event; audit_log precedent,
-- migrations/000-baseline.sql, which also carries event_id with no FK).
-- Retention 90 days + pruning job (D-AI9, decided); the pruning job itself
-- is a follow-up step, not this migration. Readable by the operator only
-- (future operator view), never a host, never a guest.
CREATE TABLE IF NOT EXISTS ai_requests (
  id TEXT PRIMARY KEY,
  stage TEXT NOT NULL,
  scope_kind TEXT NOT NULL,
  scope_hash TEXT NOT NULL,
  event_id TEXT,
  action TEXT NOT NULL,
  refusal_code TEXT,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  input_chars INTEGER NOT NULL,
  output_chars INTEGER NOT NULL,
  sources_count INTEGER NOT NULL,
  latency_ms INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_requests_scope ON ai_requests(scope_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_ai_requests_created ON ai_requests(created_at);
