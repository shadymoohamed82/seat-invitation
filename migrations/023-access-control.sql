-- 023-access-control.sql — access-control slice 0: schema only.
--
-- Design: /home/hatch/tmp-verify/access-control-20261212/REPORT.md +
-- slice-a-lock.md §6.1, adapted to this codebase's dialect (SQLite
-- dialect, TEXT ids, TEXT ISO timestamps, INTEGER booleans — the
-- 001/021/022 precedent) and to the pricing-flexibility decision
-- (2026-12-12: subscription vs per-event is UNDECIDED, so nothing
-- here hard-codes per-event-only assumptions).
--
-- ADDITIVE ONLY, SHADOW ONLY: two columns, two new tables, no row
-- modified, NO backfill in this migration. Existing events keep
-- published_at NULL and no pass row until slice 5 runs the
-- grandfathering backfill (shape defined in
-- src/features/access/backfill-plan.ts). Nothing reads these tables
-- to block anything in slice 0: the access module only logs
-- would-block decisions when ACCESS_LOCK_MODE=shadow, and the flag
-- defaults to off. Rollback = flag off; these rows stay harmless.
--
-- Sign-in independence (2026-12-12): everything here keys off
-- account_id / event id, never a credential — a future OAuth or
-- passkey identity needs no schema change in this slice.
--
-- host_accounts.is_operator: Shady alone (slice A §4). Set by direct
-- DB action only, never from any UI. Default 0 for every account.
--
-- events.published_at: NULL = not published. For events created
-- after slice 1 that means "private draft"; for events that existed
-- before this migration it means "not yet grandfathered" until the
-- slice-5 backfill sets it to created_at. The column alone never
-- proves payment — entitlement is the attached pass below.
--
-- event_passes: one row per entitlement grant. A pass is a credit
-- WITH IDENTITY (slice A §2.1): its own row, state, guest cap,
-- source and audit trail — never a mutable balance counter, so
-- double-spend/drift bugs have nowhere to live. Attachment to an
-- event is UNIQUE and immutable once set (enforced in slice 1's
-- publish transaction); a pass can never move to another event.
--
-- PRICING FLEXIBILITY (the two columns that keep both futures open):
--   kind             'event_pass' today. A future subscription does
--                    NOT need a new entitlement table: either it
--                    periodically grants kind='subscription_event'
--                    passes (one per period, same publish path), or
--                    the access module answers publish checks from
--                    a subscriptions table directly — the decision
--                    type already carries kind='subscription'.
--   subscription_ref opaque id of the future subscription row that
--                    minted this pass, NULL for per-event grants.
--                    Deliberately no FK yet: the subscriptions table
--                    does not exist, and adding the FK later is one
--                    additive migration, not a reshape.
-- source/source_ref: UNIQUE together = the idempotency key for
-- grants (manual code redemption in v1, provider webhook later).
-- NULL source_ref rows never collide (standard SQL NULL semantics,
-- both SQLite and Postgres), which is what system/grandfathered
-- grants want. price_minor/currency are a snapshot written only by
-- server-side grant code, never trusted from a client.
-- account_id NULL only for system passes (grandfathered/demo).
-- status: available | active | consumed | expired | refunded |
-- revoked (validated in src/features/access, house style: no CHECK
-- constraints in migrations). guest_cap is billable guests = seats
-- (sum of party sizes), bands 120/300/600 decided 2026-12-12.
--
-- access_audit_log: append-only money trail (slice A §5.4). Every
-- grant/revoke/extend/cap-change/move/publish/consumption/operator
-- view lands here with actor, before/after JSON and a typed reason.
-- No FKs (audit_log / ai_requests precedent: the trail outlives the
-- rows it describes). NEVER stored here: secrets, tokens, PINs,
-- entry codes, passwords, guest PII. Retention: keep.
ALTER TABLE host_accounts ADD COLUMN is_operator INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN published_at TEXT;
CREATE TABLE IF NOT EXISTS event_passes (
  id TEXT PRIMARY KEY,
  account_id TEXT REFERENCES host_accounts(id),
  attached_event_id TEXT UNIQUE REFERENCES events(id),
  kind TEXT NOT NULL DEFAULT 'event_pass',
  subscription_ref TEXT,
  status TEXT NOT NULL,
  guest_cap INTEGER NOT NULL,
  source TEXT NOT NULL,
  source_ref TEXT,
  price_minor INTEGER,
  currency TEXT,
  granted_by TEXT,
  note TEXT,
  granted_at TEXT NOT NULL,
  expires_at TEXT,
  activated_at TEXT,
  consumed_at TEXT,
  UNIQUE (source, source_ref)
);
CREATE INDEX IF NOT EXISTS idx_event_passes_account ON event_passes(account_id, status);
CREATE TABLE IF NOT EXISTS access_audit_log (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT,
  actor_kind TEXT NOT NULL,
  action TEXT NOT NULL,
  pass_id TEXT,
  event_id TEXT,
  target_account_id TEXT,
  before_json TEXT,
  after_json TEXT,
  reason TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_access_audit_created ON access_audit_log(created_at);
CREATE INDEX IF NOT EXISTS idx_access_audit_event ON access_audit_log(event_id, created_at);
