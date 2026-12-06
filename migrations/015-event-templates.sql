-- 015-event-templates.sql — saved event templates (Template library,
-- Variant 2, full-team round Phase 2).
--
-- A template is a SNAPSHOT of one event's setup, saved under a name
-- so the host (or Shady, done-for-you) can start next year's dinner
-- from it instead of rebuilding the hall. What it stores, in
-- snapshot_json (validated with zod on every read — never trust a
-- stored row blindly):
--   hall: the venue's resolved tables + theme + features + photo,
--     frozen at save time (never a pointer at a live venue row, so
--     editing the hall later cannot drift the template);
--   meals (EN + AR), link mode, general-open, seat cap, pick mode,
--   auto-approve-clean, invite text, custom questions, theme
--   override, approval expectation, door mode.
-- What it NEVER stores (same never-carry list as Duplicate v1.4):
--   guests, bookings, holds, check-ins, statuses, tokens, entry
--   codes, the host secret, the recovery code, the deputy, the door
--   PIN, the numbers deadline, the date, or the name. Seating rules
--   name guests, so they cannot be re-created on a new event either:
--   rules_json keeps only a COUNT per kind (so the host can see what
--   the source event had), and apply copies zero rules.
--
-- PRIVACY: templates are private. owner_account_id is the account
-- that owns the template (null = saved through a secret host link);
-- source_event_id is provenance only — NO foreign key, so deleting
-- the source event never deletes the template, and the template
-- survives the demo reset. The demo event can never be templated
-- (enforced in src/lib/templates.ts, not here).
--
-- ADDITIVE ONLY: a new table + two indexes, no row modified, no
-- column added. Same statement on both stores (SQLite + Postgres 16).
CREATE TABLE IF NOT EXISTS event_templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  owner_account_id TEXT,
  source_event_id TEXT,
  snapshot_json TEXT NOT NULL,
  rules_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_templates_owner ON event_templates(owner_account_id);
CREATE INDEX IF NOT EXISTS idx_event_templates_source ON event_templates(source_event_id);
