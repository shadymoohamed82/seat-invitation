-- 029-client-labels.sql — Wave 3 Slice 4: private client label
-- per event (organizer portfolio separation without a company
-- entity; wedding-host Idea 2, atlas W3-06).
--
-- NUMBERING: 028 is Wave 3 Slice 3's my-halls migration; this
-- slice takes 029. Merge order 1 → 2 → 3 → 4 keeps both.
--
-- PRIVACY BY SHAPE: the label lives in its OWN table, never on
-- the events row — so it structurally cannot ride in
-- publicEvent / listVisibleEvents / guest or door payloads. Only
-- the owning account's portfolio reads it (owner_account_id is
-- part of every query), and it grants no access to anyone: a
-- label is a tag, not an entity. Additive only, no backfill.
CREATE TABLE IF NOT EXISTS event_client_labels (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  owner_account_id TEXT NOT NULL REFERENCES host_accounts(id),
  label TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_event_client_labels_owner ON event_client_labels(owner_account_id);
