-- 005-orphan-v211-live-proof.sql — ONE-TIME data migration.
--
-- Deletes ONE orphaned scratch event left on the live database by the
-- v2.11 live-auth verification, round 1 (2026-12-03): the coordinator's
-- probe created the event, then its claim call used the wrong body
-- field (`hostSecret` — the claim route expects `secret`), so the
-- claim 403'd and the event was never owned. The host secret was
-- never stored anywhere, so the event is unrecoverable through the
-- API (no owner, no secret, no deputy, not demo) — the only deletion
-- path is this migration, by exact id. The event is empty (0 guests,
-- 0 bookings, 0 check-ins); the probe account that created it owns
-- nothing and is NOT touched (there is no delete-account endpoint,
-- and the account itself is harmless).
--
-- Orphan: id '15f84e25-74a2-45b8-a4f9-9f12524316ff',
-- name 'V211 Live Proof 1796305765034'. The demo event is never
-- touched (no rule matches it). Deletes mirror deleteEvent() in
-- src/lib/events.ts and migration 003: tombstones FIRST
-- (deleted_events + deleted_event_invites, so the old link still
-- answers "deleted by the host"), then check-ins, bookings, guests,
-- seats, tables, rules, and the event itself. Deletes are explicit
-- rather than relying on ON DELETE CASCADE, so SQLite and Postgres
-- behave the same. On a fresh database every statement matches zero
-- rows. Do not add new scratch ids here after this ships — new
-- orphans get a NEW numbered migration.
--
-- Tombstones first, exactly as deleteEvent() writes them.
INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
  SELECT id, name, '2026-12-03T13:52:00.000Z' FROM events
  WHERE id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';

INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at)
  SELECT g.token, g.event_id, e.name, '2026-12-03T13:52:00.000Z'
  FROM guests g JOIN events e ON e.id = g.event_id
  WHERE g.event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff' AND g.token IS NOT NULL;

DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff');
DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff');
DELETE FROM guests WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM seats WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM tables WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM keep_apart WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM seating_rules WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM seat_hold_requests WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM guest_link_resends WHERE event_id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
DELETE FROM events WHERE id = '15f84e25-74a2-45b8-a4f9-9f12524316ff';
