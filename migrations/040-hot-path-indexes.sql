-- 040-hot-path-indexes.sql — slice H engineering audit (query load).
-- Indexes for hot-path lookups that had none, proven by the route
-- audit (see tests/query-budgets-slice-h.test.ts for the query
-- counts; EXPLAIN QUERY PLAN pins these on SQLite):
--
-- 1. tables(event_id): every hall read (listTables, stats seat
--    check, check-in seatless check, layout delete) filtered
--    tables by event with NO index — a scan of every event's
--    tables on every dashboard/invite load, growing with the
--    whole platform, not with the event.
-- 2. events(owner_account_id, created_at): the home list
--    (WHERE id = ? OR owner_account_id = ? ORDER BY created_at)
--    and account export/erasure lookups scanned all events.
-- 3. guests(event_id, status, approved): the 3 s version
--    fingerprint + still-outside + stats group/filter guests by
--    event+status+approved; idx_guests_event alone left the
--    status/approved filtering to a per-event scan.
-- 4. seat_hold_requests(guest_id): the invite payload reads one
--    guest's requests; only (event_id, status) existed.
-- 5. checkin_events(scanned_at): operator usage counts
--    (check-ins in the last 30 days) scanned the whole trail.
-- Additive only; IF NOT EXISTS keeps re-runs and partially
-- migrated databases safe on both stores.
CREATE INDEX IF NOT EXISTS idx_tables_event ON tables(event_id);
CREATE INDEX IF NOT EXISTS idx_events_owner_created ON events(owner_account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_guests_event_status_approved ON guests(event_id, status, approved);
CREATE INDEX IF NOT EXISTS idx_hold_requests_guest ON seat_hold_requests(guest_id);
CREATE INDEX IF NOT EXISTS idx_checkin_events_scanned ON checkin_events(scanned_at);
