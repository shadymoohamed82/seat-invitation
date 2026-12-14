-- 038-account-data-erasure.sql — market gaps 9.10.
-- Account data export + safe erasure path.
--
-- audit_log.account_id: account-level actions (data export,
-- erasure request/cancel) had no attributable row — event_id is
-- NULL for them and the detail must never carry the email. The new
-- column names the account WITHOUT a foreign key on purpose: the
-- audit trail must survive account anonymisation/erasure, so an FK
-- (which would block or cascade) is exactly wrong here. Erasure
-- execution anonymises by NULLing this column, never by deleting
-- audit rows.
ALTER TABLE audit_log ADD COLUMN account_id TEXT;
CREATE INDEX IF NOT EXISTS idx_audit_log_account ON audit_log(account_id);

-- erasure_requests: the recorded, cancellable request. Execution is
-- a deliberate operator process (docs/account-data-erasure.md) —
-- this table is the queue, never an auto-delete trigger. preview_json
-- holds COUNTS ONLY (what the owner was shown), never names/emails.
-- One pending request per account, enforced by the partial unique
-- index (valid in both SQLite and Postgres).
CREATE TABLE IF NOT EXISTS erasure_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES host_accounts(id),
  status TEXT NOT NULL DEFAULT 'pending',
  preview_json TEXT NOT NULL DEFAULT '{}',
  requested_at TEXT NOT NULL,
  cancelled_at TEXT,
  resolved_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_erasure_one_pending
  ON erasure_requests(account_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_erasure_account ON erasure_requests(account_id);
