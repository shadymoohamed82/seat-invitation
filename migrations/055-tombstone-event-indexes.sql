-- 055-tombstone-event-indexes.sql — recovery6 lane C DB audit.
-- Tombstone tables keyed only by token (PK): every event-scoped
-- touch scanned the whole platform's deleted rows —
-- restoreGuest undo lookup, deleteEvent tombstone cleanup
-- (src/features/events/delete.ts), and account erasure
-- (erasure-execution.ts deletes by event_id for both tables).
-- Same defect class as 040/041/042/047, verified by
-- tests/recovery6-c-db.test.ts (EXPLAIN QUERY PLAN SEARCH).
-- Additive only; IF NOT EXISTS keeps re-runs and partially
-- migrated databases safe on both stores. Deploy must run
-- db:migrate (the code works without these, just slower).
CREATE INDEX IF NOT EXISTS idx_deleted_guests_event ON deleted_guests(event_id);
CREATE INDEX IF NOT EXISTS idx_deleted_invites_event ON deleted_event_invites(event_id);
