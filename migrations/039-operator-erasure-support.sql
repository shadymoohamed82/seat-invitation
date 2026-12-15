-- 039-operator-erasure-support.sql — market-gaps2 slice B.
-- Erasure execution operator queue + support break-glass (D8).
--
-- erasure_requests gains the review/execution trail: who reviewed,
-- why, who executed, and the executed COUNTS (never names). The
-- status lifecycle becomes pending -> approved -> executed, or
-- pending -> rejected; 'cancelled' stays the owner's withdrawal.
-- No FK on the operator columns on purpose (the 038 audit_log
-- precedent): the trail must survive any later account change.
ALTER TABLE erasure_requests ADD COLUMN reviewed_at TEXT;
ALTER TABLE erasure_requests ADD COLUMN reviewed_by_account_id TEXT;
ALTER TABLE erasure_requests ADD COLUMN review_reason TEXT;
ALTER TABLE erasure_requests ADD COLUMN executed_at TEXT;
ALTER TABLE erasure_requests ADD COLUMN executed_by_account_id TEXT;
ALTER TABLE erasure_requests ADD COLUMN execution_json TEXT;

-- host_accounts.erased_at: execution anonymises the account row
-- into a tombstone (email/password/name scrubbed, sessions and
-- identities deleted) instead of deleting it, so retained
-- accounting rows (event_passes, activation_*, erasure_requests)
-- keep a valid FK target that carries no personal data.
ALTER TABLE host_accounts ADD COLUMN erased_at TEXT;

-- support_access_grants (D8 break-glass): one row per time-bound,
-- reasoned, operator-only read grant into ONE owned event's
-- aggregate counts. No standing access exists: a grant expires
-- (<= 60 minutes, enforced in code), can be revoked early, is
-- never extendable, and every grant/use/revoke is audit-logged.
-- event_id/target are plain identifiers without FKs so the grant
-- trail survives event/account erasure (counts of uses stay
-- provable after the data is gone).
CREATE TABLE IF NOT EXISTS support_access_grants (
  id TEXT PRIMARY KEY,
  operator_account_id TEXT NOT NULL,
  target_account_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT 'event_counts',
  reason TEXT NOT NULL,
  granted_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoked_by_account_id TEXT,
  revoke_reason TEXT,
  last_used_at TEXT,
  use_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_support_grants_operator
  ON support_access_grants(operator_account_id, granted_at);
CREATE INDEX IF NOT EXISTS idx_support_grants_event
  ON support_access_grants(event_id, granted_at);
