-- 051-reminder-default-triggers.sql — proactive reminder moments.
--
-- The reminder-defaults slice adds four system-derived domain event
-- types (reminder.awaiting_reply / approvals_waiting /
-- unseated_confirmed / door_not_ready) so the organizer is reminded
-- from system state without authoring a rule first. The event-type
-- CHECK lists from 045/049 are closed, so the four tables carrying
-- them are REBUILT with the widened list (010 precedent: CREATE
-- <name>_new, INSERT ... SELECT, DROP, RENAME, recreate indexes
-- with their original names (IF NOT EXISTS, the 010 precedent:
-- pg-mem keeps the index name across DROP TABLE); one uniform
-- path for SQLite and
-- Postgres, no dialect branching). No column, row or index shape
-- changes — only the CHECK vocabulary grows. Payloads for the new
-- types are empty (catalog-enforced): there is still no recipient
-- or message-body column anywhere, so automatic sending has
-- nowhere to live.
CREATE TABLE automation_rules_new (
  tenant_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
  trigger_type TEXT NOT NULL CHECK (trigger_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached', 'reminder.awaiting_reply',
    'reminder.approvals_waiting', 'reminder.unseated_confirmed',
    'reminder.door_not_ready')),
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
INSERT INTO automation_rules_new SELECT * FROM automation_rules;
DROP TABLE automation_rules;
ALTER TABLE automation_rules_new RENAME TO automation_rules;
CREATE INDEX IF NOT EXISTS idx_automation_rules_tenant_trigger
  ON automation_rules(tenant_id, trigger_type, enabled);

CREATE TABLE automation_outbox_new (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached', 'reminder.awaiting_reply',
    'reminder.approvals_waiting', 'reminder.unseated_confirmed',
    'reminder.door_not_ready')),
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
INSERT INTO automation_outbox_new SELECT * FROM automation_outbox;
DROP TABLE automation_outbox;
ALTER TABLE automation_outbox_new RENAME TO automation_outbox;
CREATE INDEX IF NOT EXISTS idx_automation_outbox_due
  ON automation_outbox(status, next_attempt_at, occurred_at);
CREATE INDEX IF NOT EXISTS idx_automation_outbox_tenant_status
  ON automation_outbox(tenant_id, status, created_at);

CREATE TABLE automation_runs_new (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  outbox_id TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached', 'reminder.awaiting_reply',
    'reminder.approvals_waiting', 'reminder.unseated_confirmed',
    'reminder.door_not_ready')),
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
INSERT INTO automation_runs_new SELECT * FROM automation_runs;
DROP TABLE automation_runs;
ALTER TABLE automation_runs_new RENAME TO automation_runs;
CREATE INDEX IF NOT EXISTS idx_automation_runs_due
  ON automation_runs(status, next_attempt_at, created_at);
CREATE INDEX IF NOT EXISTS idx_automation_runs_tenant_status
  ON automation_runs(tenant_id, status, created_at);

CREATE TABLE automation_inbox_new (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  run_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached', 'reminder.awaiting_reply',
    'reminder.approvals_waiting', 'reminder.unseated_confirmed',
    'reminder.door_not_ready')),
  kind TEXT NOT NULL CHECK (kind IN ('organizer_task', 'draft_message')),
  detail_slug TEXT NOT NULL,
  priority TEXT CHECK (priority IN ('low', 'normal', 'high')),
  channel TEXT CHECK (channel IN ('whatsapp', 'email', 'sms')),
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'done', 'dismissed')),
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, idempotency_key)
);
INSERT INTO automation_inbox_new SELECT * FROM automation_inbox;
DROP TABLE automation_inbox;
ALTER TABLE automation_inbox_new RENAME TO automation_inbox;
CREATE INDEX IF NOT EXISTS idx_automation_inbox_tenant_status
  ON automation_inbox(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_automation_inbox_occasion
  ON automation_inbox(occasion_id);
