-- 019-event-identity-overrides.sql — per-event organizer-identity
-- overrides (Phase 4, Direction 1+2, step O5).
--
-- WHAT IT DOES (additive only — one new table, no row rewritten,
-- no column added, no backfill):
--   * event_identity_overrides — one row per event that overrides
--     any part of its organizer identity (the host line, the host
--     name, the mark). No row = "use the organizer default"
--     (decision D7: profile changes apply live at read time to
--     events without overrides; an override affects ONE event only,
--     and a later profile change never retro-changes it).
--
-- COLUMNS (every value NULL = "use organizer default"):
--   * show_on_invitations — INTEGER: 1 = show the host line on
--     this event, 0 = hide it (the per-event hide). NULL = the
--     profile's show_on_invitations switch.
--   * display_name / display_name_ar — a custom host name for this
--     event, EN + AR separately entered (the profile's name rule:
--     show the matching script, fall back to the other as typed).
--     When EITHER is set, the pair is this event's name — the
--     profile's names do not mix in (a custom English name with no
--     custom Arabic name shows the English name in Arabic, as
--     typed, exactly like the profile fallback).
--   * mark_mode — TEXT: 'monogram' = monogram only, 'none' =
--     hidden, NULL = the organizer default (logo or monogram).
--     There is NO per-event image upload in the proposal and no
--     per-event mark storage — the mark override is a SELECTION,
--     never an upload.
--
-- NO column is added to `events` (proposal §5: no events column is
-- needed; the POST_BASELINE_COLUMNS allowlist stays untouched).
-- The FK carries ON DELETE CASCADE: deleting an event deletes its
-- overrides with it (the organizer_profiles precedent, 017).
-- A PUT that clears every field deletes the row (the upsert in
-- src/lib/event-identity-overrides.ts), so "no row" always means
-- "no overrides".
--
-- Same statement on both stores (SQLite + Postgres 16). The runner
-- executes one file on both stores (the 016 rule — no per-store
-- branching).
CREATE TABLE IF NOT EXISTS event_identity_overrides (
  event_id TEXT PRIMARY KEY REFERENCES events(id) ON DELETE CASCADE,
  show_on_invitations INTEGER,
  display_name TEXT,
  display_name_ar TEXT,
  mark_mode TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
