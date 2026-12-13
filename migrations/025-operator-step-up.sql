-- 025-operator-step-up.sql — access-control slice 4 + atlas W2-02:
-- operator step-up stamp + ledger/audit lookup indexes.
--
-- NUMBERING NOTE for the coordinator: slice 3 uses
-- 024-access-cap-cancelled.sql and atlas W2-04 also claimed a 024
-- (orphan) in its own package. This slice therefore starts at 025;
-- renumber reconciliation across staged packages is the
-- coordinator's at push time (push order slice 0 → 1 → 2 → 3 → 4).
--
-- host_sessions.step_up_at / step_up_method: the operator step-up
-- stamp (slice A §4). A sensitive operator mutation requires a
-- FRESH stamp on the operator's own session row — proof the human
-- re-authenticated minutes ago, not merely holds a 30-day cookie.
-- step_up_method records HOW ('password' today; 'passkey' when the
-- auth-modernization round lands Better Auth passkeys — operator
-- passkey is mandatory before the lock goes live, and the step-up
-- gate refuses password once ACCESS_LOCK_MODE=enforce). The stamp
-- is per-session, so revoking the session revokes the step-up with
-- it. NULL = never stepped up. No credential material is stored:
-- only when, and by which method family.
--
-- Indexes: the operator ledger filters passes by status/source and
-- the audit view reads by pass/target — indexed lookups, never a
-- table scan over the money trail. Additive only; rollback = flag
-- off + routes unreached, columns stay harmless.
ALTER TABLE host_sessions ADD COLUMN step_up_at TEXT;
ALTER TABLE host_sessions ADD COLUMN step_up_method TEXT;
CREATE INDEX IF NOT EXISTS idx_event_passes_status_source ON event_passes(status, source, granted_at);
CREATE INDEX IF NOT EXISTS idx_access_audit_pass ON access_audit_log(pass_id, created_at);
CREATE INDEX IF NOT EXISTS idx_access_audit_target ON access_audit_log(target_account_id, created_at);
