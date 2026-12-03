-- 002-rate-limit-counters.sql — atomic rate-limit counters (proposal 3, option A).
--
-- One row per rate-limit key, claimed by a single-statement upsert in
-- src/lib/rate-limit.ts (checkShared): the window rollover is in the
-- same statement as the increment, under one row lock, so two racing
-- instances cannot reset each other's counts. `key` is the full
-- `{preset}:{scope}:{identity}` key (see src/lib/api.ts); `window_start`
-- is epoch milliseconds of the first hit in the current fixed window.
--
-- SQLite dialect; the migration runner translates to Postgres with the
-- existing translator (plain INSERT … ON CONFLICT needs no translation
-- beyond `?` → `$n`, which the translator already does).
--
-- Idempotent: the application also creates this table lazily
-- (CREATE TABLE IF NOT EXISTS, once per database adapter) on first
-- use, so a database that has never run this migration still works;
-- applying this file afterwards is a no-op.
--
-- The old rate_limit_hits table is deliberately NOT dropped here — it
-- stays until the new counter is proven live; a later migration drops it.
CREATE TABLE IF NOT EXISTS rate_limit_counters (
  key TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL
);
