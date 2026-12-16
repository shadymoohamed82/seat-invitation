-- 042-fk-cascade-indexes.sql — hardening slice B audit.
-- Remaining foreign-key / lookup columns with no leading index, so
-- cascade deletes and account-scoped reads scanned the whole table
-- across ALL events/accounts (same defect class as 040/041,
-- verified against the migrated schema's FK list):
--
-- 1. keep_apart(guest_a_id) / keep_apart(guest_b_id) and
--    seating_rules(guest_a_id) / seating_rules(guest_b_id): both
--    composite FKs ON DELETE CASCADE from guests — deleting one
--    guest scanned every event's rules; keptApartFrom also filters
--    by guest in both directions.
-- 2. activation_requests(account_id, created_at): account export
--    reads by account ordered by created_at; only (status) and
--    (event_id, status) existed.
-- 3. activation_codes(request_id) / activation_codes(redeemed_pass_id):
--    FK columns with no index (request/pass deletion checks scan).
-- 4. workspace_invites(invited_by_account_id) /
--    workspace_invites(accepted_by_account_id): erasure deletes by
--    either column; export lists by inviter.
-- 5. workspaces(created_by_account_id): erasure/export by creator.
-- 6. halls(photo_hash): photo reference check on erasure and the
--    owner+photo lookup filter by hash with no index.
-- 7. support_access_grants(target_account_id, granted_at): grants
--    are listed/audited by target account; only operator/event
--    indexes existed.
-- 8. hall_event_keys(owner_account_id): erasure deletes by owner;
--    the table's only index was the idempotency-key PK.
-- 9. auth_verifications(expires_at): expired-verification cleanup
--    filters by expiry; only identifier was indexed.
-- Additive only; IF NOT EXISTS keeps re-runs and partially
-- migrated databases safe on both stores. Deploy must run
-- db:migrate (the code works without these, just slower).
CREATE INDEX IF NOT EXISTS idx_keep_apart_guest_a ON keep_apart(guest_a_id);
CREATE INDEX IF NOT EXISTS idx_keep_apart_guest_b ON keep_apart(guest_b_id);
CREATE INDEX IF NOT EXISTS idx_seating_rules_guest_a ON seating_rules(guest_a_id);
CREATE INDEX IF NOT EXISTS idx_seating_rules_guest_b ON seating_rules(guest_b_id);
CREATE INDEX IF NOT EXISTS idx_activation_requests_account ON activation_requests(account_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activation_codes_request ON activation_codes(request_id);
CREATE INDEX IF NOT EXISTS idx_activation_codes_redeemed_pass ON activation_codes(redeemed_pass_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invites_invited_by ON workspace_invites(invited_by_account_id);
CREATE INDEX IF NOT EXISTS idx_workspace_invites_accepted_by ON workspace_invites(accepted_by_account_id);
CREATE INDEX IF NOT EXISTS idx_workspaces_created_by ON workspaces(created_by_account_id);
CREATE INDEX IF NOT EXISTS idx_halls_photo_hash ON halls(photo_hash);
CREATE INDEX IF NOT EXISTS idx_support_grants_target ON support_access_grants(target_account_id, granted_at);
CREATE INDEX IF NOT EXISTS idx_hall_event_keys_owner ON hall_event_keys(owner_account_id);
CREATE INDEX IF NOT EXISTS idx_auth_verifications_expires ON auth_verifications(expires_at);
