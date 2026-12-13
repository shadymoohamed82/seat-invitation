-- 028-my-halls.sql — Wave 3 Slice 3: My halls home (atlas W3-03/W3-04,
-- audit T3/T4, wedding/host/hall design §HO).
--
-- A hall is a VERSIONED OWNED ASSET, not a venue row an event happens
-- to point at: halls (owner-scoped) -> hall_setups (named variants:
-- Dinner 120 / Standing 250) -> hall_setup_versions (append-only
-- layout documents). Editing a hall inserts a NEW version row; an
-- event PINS the version it was created with (events.hall_id +
-- events.hall_setup_version_id, both nullable — no-hall events and
-- every pre-028 event keep NULL and behave exactly as before), so
-- tidying a hall can never silently move a booked guest (the event's
-- own tables/seats rows are already its snapshot; the pin records
-- WHICH hall version that snapshot came from).
--
-- Photos are REFERENCED BY HASH, never copied per event:
-- hall_photos is content-addressed (SHA-256 of the stored data URL
-- is the primary key), halls.photo_hash points at the one stored
-- copy, and re-saving the same photo — into another hall, another
-- version, another night — inserts nothing. One hero photo per hall
-- in v1 (storage law: ~270 KB/photo against the free-tier database).
--
-- hall_event_keys is the one-tap creation idempotency ledger: one
-- row per (key) the client minted for one tap; a double-tap replays
-- the same event instead of creating a twin. It stores NO secret —
-- the host secret is shown once by the creating response only.
--
-- group_label reserves the men/women paired-hall grouping (atlas
-- W3-10: designed now, built in its own round) so that round needs
-- no migration surgery. Archived halls are never hard-deleted while
-- past nights pin them.
--
-- ADDITIVE ONLY: four new tables, two nullable columns, indexes.
-- No row modified, no backfill (existing custom venues are NOT
-- auto-converted into halls — the owner explicitly saves one).
-- Same statements on both stores (SQLite + Postgres 16).
CREATE TABLE IF NOT EXISTS hall_photos (
  hash TEXT PRIMARY KEY,
  data_url TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS halls (
  id TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL REFERENCES host_accounts(id),
  name TEXT NOT NULL,
  name_ar TEXT,
  city TEXT NOT NULL DEFAULT '',
  photo_hash TEXT REFERENCES hall_photos(hash),
  defaults_json TEXT NOT NULL DEFAULT '{}',
  group_label TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_halls_owner ON halls(owner_account_id, archived);
CREATE TABLE IF NOT EXISTS hall_setups (
  id TEXT PRIMARY KEY,
  hall_id TEXT NOT NULL REFERENCES halls(id),
  name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hall_setups_hall ON hall_setups(hall_id);
CREATE TABLE IF NOT EXISTS hall_setup_versions (
  id TEXT PRIMARY KEY,
  setup_id TEXT NOT NULL REFERENCES hall_setups(id),
  version_no INTEGER NOT NULL,
  layout_json TEXT NOT NULL,
  features_json TEXT,
  theme_json TEXT NOT NULL,
  capacity INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (setup_id, version_no)
);
CREATE INDEX IF NOT EXISTS idx_hall_setup_versions_setup ON hall_setup_versions(setup_id, version_no);
ALTER TABLE events ADD COLUMN hall_id TEXT;
ALTER TABLE events ADD COLUMN hall_setup_version_id TEXT;
CREATE INDEX IF NOT EXISTS idx_events_hall_date ON events(hall_id, date);
CREATE TABLE IF NOT EXISTS hall_event_keys (
  idempotency_key TEXT PRIMARY KEY,
  owner_account_id TEXT NOT NULL,
  hall_id TEXT NOT NULL,
  event_id TEXT,
  created_at TEXT NOT NULL
);
