-- 004-rate-limit-window-bigint.sql — window_start must be BIGINT, not INTEGER.
--
-- 002 created rate_limit_counters with window_start INTEGER, but the
-- counter stores epoch MILLISECONDS (Date.now() is about 1.8e12),
-- far past the 32-bit INTEGER ceiling (2,147,483,647). SQLite stores
-- 64-bit ints and pg-mem does not enforce the range, so every test
-- passed — but real Postgres rejects the upsert with "value out of
-- range", and the fail-closed limiter turned every booking, check-in
-- and auth request into a 429 on live. This migration rebuilds the
-- table with BIGINT.
--
-- Cross-dialect on purpose (CREATE / INSERT..SELECT / DROP / RENAME
-- all work on SQLite and Postgres) so no runner change is needed.
-- One transaction (the runner's), so readers never see a missing
-- table. 002 is immutable (checksum) and stays as the historical
-- record; the lazy DDL in src/lib/rate-limit.ts is fixed to BIGINT
-- in the same change.
CREATE TABLE IF NOT EXISTS rate_limit_counters_new (
  key TEXT PRIMARY KEY,
  window_start BIGINT NOT NULL,
  count INTEGER NOT NULL
);
INSERT INTO rate_limit_counters_new (key, window_start, count)
  SELECT key, window_start, count FROM rate_limit_counters;
DROP TABLE rate_limit_counters;
ALTER TABLE rate_limit_counters_new RENAME TO rate_limit_counters;
