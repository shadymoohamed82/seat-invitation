-- 009-orphan-w3-live-proof.sql — ONE-TIME data migration.
--
-- Deletes ONE orphaned scratch event left on the live database by
-- the Wave 3 coordinator's own live regression (2026-12-03): the
-- proof script asserted the VIP flag and the general-link cookie
-- counting live, then died on a wrong assertion in the proof script
-- itself (the Python urllib jar did not store the marker cookie;
-- curl later proved the route correct) BEFORE reaching the DELETE
-- step — so the host secret and recovery code were never saved and
-- the event is unrecoverable through the API (no owner, no secret,
-- no deputy, not demo) — the only deletion path is this migration,
-- by exact id. The event holds the proof's own data (2 guests,
-- 2 bookings: one VIP-assigned, one plain-assigned) and nothing
-- else; no other person used it.
--
-- Orphan: id '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c',
-- name 'W3 Live Proof', created 2026-12-03T16:36:00.000Z.
-- The demo event is never touched (no rule matches it). Deletes
-- mirror deleteEvent() in src/lib/events.ts and migration 008:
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
-- (2026-12-03 18:42 EET = 16:42 UTC).
INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
  SELECT id, name, '2026-12-03T16:42:00.000Z' FROM events
  WHERE id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';

INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at)
  SELECT g.token, g.event_id, e.name, '2026-12-03T16:42:00.000Z'
  FROM guests g JOIN events e ON e.id = g.event_id
  WHERE g.event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c' AND g.token IS NOT NULL;

DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c');
DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c');
DELETE FROM guests WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM seats WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM tables WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM keep_apart WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM seating_rules WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM seat_hold_requests WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM guest_link_resends WHERE event_id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
DELETE FROM events WHERE id = '4d1b1bec-e765-4a07-b0ec-3e3cadc0b57c';
