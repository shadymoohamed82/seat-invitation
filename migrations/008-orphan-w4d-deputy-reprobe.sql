-- 008-orphan-w4d-deputy-reprobe.sql — ONE-TIME data migration.
--
-- Deletes ONE orphaned scratch event left on the live database by
-- Worker D's deputy re-probe (2026-12-03): the probe's claim step
-- failed (it tried to name a deputy before claiming the event into
-- an account), so the event was never owned, and the script never
-- persisted the host secret — the event is unrecoverable through
-- the API (no owner, no secret, no deputy, not demo) — the only
-- deletion path is this migration, by exact id. The event is empty
-- (0 guests, 0 bookings, 0 check-ins); the probe account that
-- created it owns nothing and is NOT touched (there is no
-- delete-account endpoint, and the account itself is harmless).
--
-- Orphan: id '11d815be-cf8a-4ab5-89a8-b87a47168cac',
-- name 'W4D Deputy Re-probe', created 2026-12-03T15:01:37.570Z.
-- The demo event is never touched (no rule matches it). Deletes
-- mirror deleteEvent() in src/lib/events.ts and migration 003:
-- tombstones FIRST (deleted_events + deleted_event_invites, so the
-- old link still answers "deleted by the host"), then check-ins,
-- bookings, guests, seats, tables, rules, and the event itself.
-- Deletes are explicit rather than relying on ON DELETE CASCADE,
-- so SQLite and Postgres behave the same. On a fresh database
-- every statement matches zero rows. Do not add new scratch ids
-- here after this ships — new orphans get a NEW numbered migration.
--
-- Tombstones first, exactly as deleteEvent() writes them.
-- deleted_at is when the orphan was reported for cleanup
-- (2026-12-03 17:38 EET = 15:38 UTC).
INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
  SELECT id, name, '2026-12-03T15:38:00.000Z' FROM events
  WHERE id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';

INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at)
  SELECT g.token, g.event_id, e.name, '2026-12-03T15:38:00.000Z'
  FROM guests g JOIN events e ON e.id = g.event_id
  WHERE g.event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac' AND g.token IS NOT NULL;

DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac');
DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac');
DELETE FROM guests WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM seats WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM tables WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM keep_apart WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM seating_rules WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM seat_hold_requests WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM guest_link_resends WHERE event_id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
DELETE FROM events WHERE id = '11d815be-cf8a-4ab5-89a8-b87a47168cac';
