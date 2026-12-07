-- 017-organizer-profiles.sql — organizer identity (Phase 4,
-- Direction 1+2, step O1).
--
-- A profile is the organizer's stable identity across all their
-- events: who hosts (display name + organization, EN + AR
-- separately entered), their mark (logo), their one brand accent
-- colour, and how guests can reach them (contact). One row per host
-- account, resolved for an event through events.owner_account_id —
-- there is deliberately NO column on events (the resolution goes
-- through the owner, so a profile change applies live at read time
-- to every claimed event without an override — decision D7).
--
-- ADDITIVE ONLY: one new table, no row modified, no column added,
-- no backfill. No profile row is created automatically — a missing
-- row (or NULL in any field) means "no profile yet" and every
-- reader falls back to today's per-event values (the 016
-- honest-NULL precedent). Unclaimed (secret-link) events have no
-- owner, so no profile resolves for them; the demo is never owned,
-- so it never shows an organizer identity.
--
-- LOGO (decision D8): DB data URL, the proven venue-photo pattern
-- (src/lib/photo-storage.ts). One logo per organizer, client-sized
-- before upload; the API caps it at 400,000 characters (the
-- template snapshot photo cap precedent) and the logo stays out of
-- list queries (the TemplateSummary precedent — no list endpoint
-- reads it in O1).
--
-- COLOURS (decision D5, stored now, APPLIED in a later step): one
-- accent colour only, taking gold's place in the same spots, with
-- a contrast check on black. colours_json holds
-- {"accent": "#RRGGBB"} or NULL ("use event/venue theme"). The
-- object is strict: any other key is refused by the API schema.
-- O1 stores the column; no guest surface reads it yet.
--
-- Same statement on both stores (SQLite + Postgres 16). The FK
-- carries ON DELETE CASCADE: deleting an account deletes its
-- profile with it (the host_sessions precedent, migration 001).
CREATE TABLE IF NOT EXISTS organizer_profiles (
  account_id TEXT PRIMARY KEY REFERENCES host_accounts(id) ON DELETE CASCADE,
  display_name TEXT,
  display_name_ar TEXT,
  organization_name TEXT,
  organization_name_ar TEXT,
  logo TEXT,
  colours_json TEXT,
  contact TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
