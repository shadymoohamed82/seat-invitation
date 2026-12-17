-- 047-scale-indexes.sql — SaaS engineering slice (scale readiness).
-- Queue/ledger/workspace/session lookups that filtered or ordered
-- with no leading index, so each scan grew with the whole platform
-- (same defect class as 040/041/042, verified against the queries):
--
-- 1. erasure_requests(status, requested_at): operator erasure queue
--    (WHERE status IN ('pending','approved') ORDER BY requested_at)
--    and pending list; only (account_id) existed.
-- 2. event_passes(granted_at): operator ledger orders by granted_at
--    DESC with optional filters; existing indexes lead with
--    account/status, so the unfiltered ledger sorted every pass.
-- 3. events(workspace_id, date): workspace event lists order by
--    date; idx_events_workspace alone left the sort per workspace.
-- 4. host_sessions(account_id, expires_at, created_at): live-session
--    list filters account + expiry, orders by created_at; only
--    (account_id) existed.
-- 5. event_templates(owner_account_id, created_at): template library
--    orders by created_at DESC; only (owner_account_id) existed.
-- Additive only; IF NOT EXISTS keeps re-runs and partially migrated
-- databases safe on both stores. Deploy must run db:migrate (the
-- code works without these, just slower).
CREATE INDEX IF NOT EXISTS idx_erasure_status_requested ON erasure_requests(status, requested_at);
CREATE INDEX IF NOT EXISTS idx_event_passes_granted ON event_passes(granted_at);
CREATE INDEX IF NOT EXISTS idx_events_workspace_date ON events(workspace_id, date);
CREATE INDEX IF NOT EXISTS idx_host_sessions_account_expiry ON host_sessions(account_id, expires_at, created_at);
CREATE INDEX IF NOT EXISTS idx_event_templates_owner_created ON event_templates(owner_account_id, created_at);
