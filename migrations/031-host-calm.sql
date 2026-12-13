-- 031-host-calm.sql — Wave 4 Slice 3: host calm.
-- Catering freeze (one row per event: the numbers the host froze,
-- later changes diff against them; drafts are never auto-sent) and
-- versioned print-pack runs (hash + card snapshot so a reprint diff
-- names exactly whose card changed). Additive only, no backfill:
-- no row = never frozen / never printed.
CREATE TABLE IF NOT EXISTS event_catering_freeze (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  frozen_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS event_print_runs (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  version INTEGER NOT NULL,
  hash TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_print_runs_event ON event_print_runs(event_id, version);
