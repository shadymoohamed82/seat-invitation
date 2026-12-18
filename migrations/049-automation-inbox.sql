-- 049-automation-inbox.sql — automation action-port inbox (S5).
--
-- ADDITIVE ONLY: one new table, no existing row or column touched.
-- The action port (src/lib/automation/automation-port.ts) turns a
-- succeeded automation run into exactly one organizer-visible item:
-- a task to do, or a message DRAFT to review. There is no recipient
-- column and no message-body column, so automatic sending has
-- nowhere to live in this schema either — a draft item names a
-- template slug + channel only, and the organizer writes and sends
-- the real message themselves, outside this system.
--
-- UNIQUE(tenant_id, idempotency_key) is the port dedupe anchor: a
-- crash between the port committing and the run being marked
-- succeeded replays the same key and can never create a second
-- task or draft. tenant_id / occasion_id carry NO foreign keys
-- (044/045 precedent): inbox rows must not block account/event
-- erasure; isolation is enforced in every query, and erasure
-- deletes these rows by tenant and by occasion.
--
-- Same statements on both stores (SQLite + Postgres), CREATE ...
-- IF NOT EXISTS keeps a re-run after a partial failure safe.
CREATE TABLE IF NOT EXISTS automation_inbox (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  occasion_id TEXT,
  run_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached')),
  kind TEXT NOT NULL CHECK (kind IN ('organizer_task', 'draft_message')),
  -- task slug for organizer_task, template slug for draft_message.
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
CREATE INDEX IF NOT EXISTS idx_automation_inbox_tenant_status
  ON automation_inbox(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_automation_inbox_occasion
  ON automation_inbox(occasion_id);
