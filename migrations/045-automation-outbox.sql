-- 045-automation-outbox.sql — durable automation outbox (agentic7 A).
--
-- ADDITIVE ONLY: four new tables, no existing row or column touched.
-- The AGENT_AUTOMATION flag stays OFF, nothing emits domain events,
-- and no worker or route exists yet, so on a live database these
-- tables simply exist, empty, until the emit-point wiring, action
-- ports, worker scheduling and organizer surface land and the
-- flag's operating requirements are verified
-- (docs/agent-automation-events.md).
--
--   automation_rules     — human-authored declarative rules, one
--                          tenant each; (tenant_id, id) is the key
--                          because rule ids are per-tenant slugs.
--   automation_outbox    — domain events awaiting dispatch.
--                          UNIQUE(tenant_id, idempotency_key) is the
--                          durable ingest anchor: a replayed emit
--                          can never create a second record.
--                          status 'dispatching' is the worker claim
--                          (lease = updated_at); a dead worker's
--                          claim is recovered back to 'pending',
--                          and a poison record dead-letters after
--                          bounded attempts instead of blocking
--                          the queue.
--   automation_runs      — one run per (outbox record, rule), ever:
--                          UNIQUE(tenant_id, idempotency_key) with
--                          a deterministic id. Approval fields are
--                          columns (not JSON) so the gate state is
--                          queryable; the action template is JSON
--                          text bound by binding_hash.
--   automation_audit_log — append-only transitions, actor + hashes
--                          only, NEVER payload values, tool inputs
--                          or secrets. No FKs (the 044 audit
--                          precedent): the trail must survive
--                          rule/outbox/run retention and account
--                          erasure, which anonymises by tenant.
--
-- tenant_id / occasion_id carry NO foreign keys (044 precedent):
-- automation rows must not block account/event erasure; tenant
-- isolation is enforced in every store query
-- (src/lib/automation/agent-events-store-db.ts), not by caller
-- discipline. Runs likewise carry no FK to outbox/rules — history
-- stays readable after retention, and the kill switch is the
-- rule's enabled flag re-checked at execution, not a cascade.
--
-- Payload/action/conditions JSON is ids-and-counts / slug
-- templates only, allowlisted before insert by the catalog; there
-- is no column that could hold a recipient or a message body, so
-- automatic sending has nowhere to live in this schema either.
--
-- Same statements on both stores (SQLite + Postgres): TEXT/
-- INTEGER/CHECK/UNIQUE are valid in both, booleans are INTEGER
-- 0/1 on both, CREATE ... IF NOT EXISTS keeps a re-run after a
-- partial failure safe, and the runner records this file's sha256
-- checksum on apply.
CREATE TABLE IF NOT EXISTS automation_rules (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached')),
  conditions_json TEXT NOT NULL,
  action_json TEXT NOT NULL,
  capabilities_json TEXT NOT NULL,
  priority INTEGER NOT NULL CHECK (priority BETWEEN -100 AND 100),
  max_attempts INTEGER NOT NULL CHECK (max_attempts BETWEEN 1 AND 5),
  backoff_base_ms INTEGER NOT NULL
    CHECK (backoff_base_ms BETWEEN 1000 AND 3600000),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, id)
);
CREATE INDEX IF NOT EXISTS idx_automation_rules_tenant_trigger
  ON automation_rules(tenant_id, trigger_type, enabled);

CREATE TABLE IF NOT EXISTS automation_outbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached')),
  version INTEGER NOT NULL CHECK (version = 1),
  idempotency_key TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'pending', 'dispatching', 'dispatched', 'dead_letter')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT NOT NULL,
  last_error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_automation_outbox_due
  ON automation_outbox(status, next_attempt_at, occurred_at);
CREATE INDEX IF NOT EXISTS idx_automation_outbox_tenant_status
  ON automation_outbox(tenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  outbox_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached')),
  action_json TEXT NOT NULL,
  binding_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN (
    'queued', 'pending_approval', 'running', 'succeeded',
    'failed_retry', 'dead_letter', 'rejected', 'expired',
    'cancelled')),
  requires_approval INTEGER NOT NULL
    CHECK (requires_approval IN (0, 1)),
  approval_requested_at TEXT,
  approval_expires_at TEXT,
  approval_decided_by TEXT,
  approval_decision TEXT CHECK (approval_decision IN (
    'pending', 'approved', 'rejected', 'expired')),
  approval_decided_at TEXT,
  approval_consumed_at TEXT,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL CHECK (max_attempts BETWEEN 1 AND 5),
  backoff_base_ms INTEGER NOT NULL
    CHECK (backoff_base_ms BETWEEN 1000 AND 3600000),
  next_attempt_at TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  result_ref TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_automation_runs_due
  ON automation_runs(status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant_status
  ON automation_runs(tenant_id, status, created_at);

CREATE TABLE IF NOT EXISTS automation_audit_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subject_kind TEXT NOT NULL
    CHECK (subject_kind IN ('rule', 'outbox', 'run')),
  subject_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'rule_registered', 'rule_enabled', 'rule_disabled',
    'event_ingested', 'event_replayed', 'event_dispatched',
    'event_dispatch_failed', 'event_dead_letter', 'event_recovered',
    'run_created', 'approval_requested', 'approval_approved',
    'approval_rejected', 'approval_expired',
    'execution_started', 'execution_succeeded', 'execution_failed',
    'execution_dead_letter', 'execution_denied',
    'run_cancelled', 'run_recovered')),
  actor_id TEXT NOT NULL,
  actor_kind TEXT NOT NULL
    CHECK (actor_kind IN ('human', 'agent', 'system')),
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- Append order (044 precedent): transitions of one subject
  -- routinely share a millisecond; the store assigns
  -- seq = MAX(seq)+1 inside the INSERT statement and readers
  -- order by (seq, created_at, id).
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_automation_audit_tenant_subject
  ON automation_audit_log(tenant_id, subject_id, seq);
CREATE INDEX IF NOT EXISTS idx_automation_audit_tenant_created
  ON automation_audit_log(tenant_id, created_at);
