-- 003-scratch-cleanup.sql — ONE-TIME data migration (v2.8 -> migrations).
--
-- Moves the scratch-cleanup rules OUT of src/lib/demo.ts
-- (SCRATCH_CLEANUP_IDS + SCRATCH_CLEANUP_RULES + SCRATCH_VENUE_NAMES),
-- which used to run on EVERY server cold start from
-- src/instrumentation.ts. Those rules only ever matched orphan test
-- events/venues left by live-verification runs whose host secrets
-- were lost, so they are one-time by nature: this file deletes them
-- once, the runner records 003 as applied, and they never run again.
--
-- The rules are copied VERBATIM from demo.ts (same ids, same exact
-- names, same creation cutoffs). The demo event is never touched
-- (no rule matches it). Deletes mirror deleteEvent() in
-- src/lib/events.ts: tombstones FIRST (deleted_events +
-- deleted_event_invites, so an old link still answers "deleted by
-- the host"), then check-ins, bookings, guests, seats, tables,
-- rules, and the event itself. Deletes are explicit rather than
-- relying on ON DELETE CASCADE, so SQLite and Postgres behave the
-- same. On a fresh database every statement matches zero rows.
--
-- The cleanup functions stay exported from src/lib/demo.ts for the
-- existing tests that call them directly; they are no longer called
-- at startup. Do not add new scratch ids here after this ships —
-- new orphans get a NEW numbered migration.
--
-- Tombstones first, exactly as deleteEvent() writes them.
INSERT OR IGNORE INTO deleted_events (event_id, event_name, deleted_at)
  SELECT id, name, '2026-12-03T12:00:00.000Z' FROM events
  WHERE id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

INSERT OR IGNORE INTO deleted_event_invites (token, event_id, event_name, deleted_at)
  SELECT g.token, g.event_id, e.name, '2026-12-03T12:00:00.000Z'
  FROM guests g JOIN events e ON e.id = g.event_id
  WHERE g.event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  ) AND g.token IS NOT NULL;

DELETE FROM checkin_events WHERE guest_id IN (SELECT id FROM guests WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  ));

DELETE FROM bookings WHERE guest_id IN (SELECT id FROM guests WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  ));

DELETE FROM guests WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM seats WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM tables WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM keep_apart WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM seating_rules WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM seat_hold_requests WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM guest_link_resends WHERE event_id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

DELETE FROM events WHERE id IN (
SELECT id FROM events
  WHERE id IN (
    '6117914d-24c9-4d3a-9ddc-3c32c7ae7f0d',
    'dbcadcac-946b-4362-98be-79428407e118',
    'e2fffb2a-511c-4ca0-9402-672db918cedd',
    '12a33f39-556b-41eb-9361-b7dbce2c9d7e',
    '7495d564-f8b2-4207-b04c-144a85c49b03',
    '819b17ee-388b-4f9f-8998-56d10c045b8d',
    'bbaaf32d-28d0-4fa4-a115-92bee5c95698',
    'ad07f339-e46f-4255-a611-d567f971f39b',
    'b7f4fc1a-630e-4ba8-8962-09a75b48bcc8',
    '151ef5e6-a558-43c9-8798-db5ecc22fca4'
  )
    OR (name = 'Live Verification Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'Delete Test Dinner' AND created_at < '2026-12-03T00:00:00.000Z')
    OR (name = 'V24 Live Proof' AND created_at < '2026-12-02T14:20:00.000Z')
    OR (name = 'V24 Live Proof Run 2' AND created_at < '2026-12-02T14:55:00.000Z')
    OR (name = 'V25 Live Proof' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' AND created_at < '2026-12-02T18:15:00.000Z')
    OR (name = 'V25 UI Create' AND created_at < '2026-12-02T18:15:00.000Z')
  );

-- Scratch custom venues from the v2.3 live-verification run.
-- Same guards as the old cleanupLiveVerificationVenues(): exact name,
-- is_custom = 1, and unreferenced by any event. Never touches the
-- demo venue (grand-hall is built-in, is_custom = 0).
DELETE FROM venues
  WHERE name IN ('Arabic Hall', 'English Hall', 'Photo Hall')
    AND is_custom = 1
    AND id NOT IN (SELECT venue_id FROM events);
