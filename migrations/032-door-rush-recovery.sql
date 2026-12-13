-- 032-door-rush-recovery.sql — Wave 4 Slice 4: door rush + guest recovery.
-- Walk-in policy per event (host choice, safe default 'host-decides':
-- the door records, the host admits; 'door-admits' lets the door admit
-- immediately; 'closed' refuses at the door). Walk-ins are real guest
-- rows flagged is_walkin so counts stay one truth: pending walk-ins
-- (approved=0) count nowhere, admitted ones count arrived+expected.
-- walkin_operation_id is the offline outbox idempotency key (unique).
-- waitlist_at stamps a guest who asked to wait when the hall was full;
-- the host sees them in the exception inbox — nothing is auto-sent.
-- Additive only, same statements on SQLite + Postgres.
ALTER TABLE events ADD COLUMN walkin_policy TEXT NOT NULL DEFAULT 'host-decides';
ALTER TABLE guests ADD COLUMN is_walkin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE guests ADD COLUMN walkin_operation_id TEXT;
ALTER TABLE guests ADD COLUMN waitlist_at TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_guests_walkin_op ON guests(walkin_operation_id);
