-- 026-orphan-df88-scratch.sql — ONE-TIME data migration (ATLAS W2-04; renumbered 024→026 at merge 2026-12-13 — 024 is access slice 3, 025 slice 4, 027 slice 6).
--
-- DF-88: deletes ONE orphaned scratch event left on the live
-- database: id 'b0667b83-7013-4d94-aacc-ca4732338935'. Its host
-- secret was lost and it was never claimed into an account, so no
-- API deletion path exists without the secret (delete is host-
-- gated) and no listing can even see it — the scoped listing
-- (listVisibleEvents) shows anonymous callers the demo only and
-- accounts only their own events, so an unowned non-demo event is
-- invisible to everyone. That invisibility is correct isolation;
-- the residue is the row itself (0 guests, no hall at last
-- record). Per the codebase rule (demo-cleanup.ts: "Do not add new
-- rules here — new orphans get a NEW numbered migration", and the
-- 005/008/009 precedent), the closure is this migration, by exact
-- id — never a name/cutoff rule, never a startup cleanup.
--
-- Guards (all in the SQL, atomic per statement):
--   * exact id only — the demo, Shady's own event, and every
--     foreign/customer event can never match;
--   * owner_account_id IS NULL — if the id were ever claimed into
--     an account, every statement below is a no-op and the event
--     survives for its owner (pinned in
--     tests/event-listing-isolation.test.ts).
--
-- Deletes mirror deleteEvent() (src/features/events/delete.ts) and
-- migration 005: tombstones FIRST (deleted_events +
-- deleted_event_invites, so an old link still answers "deleted by
-- the host"), then check-ins, bookings, seat release (composite
-- FKs to guests, migration 011), guests, seats, tables, rules,
-- identity overrides, and the event itself. Explicit rather than
-- relying on ON DELETE CASCADE, so SQLite and Postgres behave the
-- same. audit_log / ai_requests / ai_create_keys /
-- event_templates.source_event_id carry no FK by design
-- (telemetry/provenance outlives the event) and are NOT touched.
-- On a fresh database every statement matches zero rows.
--
-- Migrations run EXPLICITLY (npm run db:migrate / deploy step),
-- never at request time: shipping this file deletes nothing until
-- the coordinator pushes it AND runs the migration. Do not add new
-- scratch ids here after this ships — new orphans get a NEW
-- numbered migration.
--
-- Tombstones first, exactly as deleteEvent() writes them.
-- deleted_at is when W2-04 closed the residue path in code
-- (2026-12-12 21:48 EET = 19:48 UTC).
INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
  SELECT id, name, '2026-12-12T19:48:00.000Z' FROM events
  WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935'
    AND owner_account_id IS NULL;

INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at)
  SELECT g.token, g.event_id, e.name, '2026-12-12T19:48:00.000Z'
  FROM guests g JOIN events e ON e.id = g.event_id
  WHERE g.event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
    AND e.owner_account_id IS NULL AND g.token IS NOT NULL;

DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935')
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935')
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
UPDATE seats SET status = 'FREE', held_by_guest_id = NULL, hold_expires_at = NULL, booked_by_guest_id = NULL
  WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM guests WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM seats WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM tables WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM keep_apart WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM seating_rules WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM seat_hold_requests WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM guest_link_resends WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM event_identity_overrides WHERE event_id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND EXISTS (SELECT 1 FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935' AND owner_account_id IS NULL);
DELETE FROM events WHERE id = 'b0667b83-7013-4d94-aacc-ca4732338935'
  AND owner_account_id IS NULL;
