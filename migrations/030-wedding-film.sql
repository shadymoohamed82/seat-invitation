-- 030-wedding-film.sql — Wave 4 Slice 2: wedding film (W4-04).
--
-- The couple's film content (photos as capped DB data URLs, bundled
-- music track id, "the night" practical rows, display-only gifts,
-- same-link phase) lives in its OWN table, one row per event, so it
-- never rides the events row into list payloads or the 3s invite
-- poll. Guests fetch it once from its own route. Music bytes are
-- never stored here — only a bundled track id (static files).
-- Additive only, no backfill: no row = no film.
CREATE TABLE IF NOT EXISTS event_wedding_film (
  event_id TEXT PRIMARY KEY REFERENCES events(id),
  film_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
