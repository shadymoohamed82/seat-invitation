-- 050-webhook-delivery.sql — approved-body webhook delivery (S5b).
--
-- ADDITIVE ONLY: three new tables, no existing row or column
-- touched. A webhook IS a send, so delivery exists only as an
-- automation run whose exact body a human approved within 24h
-- (src/lib/ops-webhooks.ts webhookDeliveryDecision). There is no
-- standing auto-fire subscription in this schema: an endpoint plus
-- a rule only ever produce runs that wait in the approval queue.
--
-- No body column: the body is ids/counts only by construction and
-- is rebuilt deterministically from the automation outbox record
-- (delivery id + event type + occurred_at + occasion + payload);
-- only its sha256 is stored, pinned at approval time, and a
-- rebuilt body that does not match the pinned hash is refused.
-- No secret column: the per-endpoint signing secret is derived as
-- HMAC(master key, endpoint id + version) and shown once; only
-- the version counter is stored, rotation bumps it. The master
-- key is an operator-set environment secret, never CRON_SECRET;
-- absent, the feature fails closed.
--
-- UNIQUE(tenant_id, run_id, endpoint_id) is the dedupe anchor:
-- the same run to the same endpoint is one delivery row ever,
-- with a stable delivery id the receiver dedupes on. tenant_id /
-- occasion_id carry NO foreign keys (044/045/049 precedent):
-- rows must not block account/event erasure; isolation is
-- enforced in every query, erasure deletes by tenant/occasion
-- and anonymises the audit trail.
--
-- Same statements on both stores (SQLite + Postgres), CREATE ...
-- IF NOT EXISTS keeps a re-run after a partial failure safe.
CREATE TABLE IF NOT EXISTS webhook_endpoints (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  url TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  secret_version INTEGER NOT NULL DEFAULT 1 CHECK (secret_version >= 1),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  disabled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_tenant
  ON webhook_endpoints(tenant_id, created_at);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  endpoint_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  occasion_id TEXT,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'event.created', 'event.published', 'guest.rsvp_confirmed',
    'guest.rsvp_declined', 'guest.checked_in',
    'seating.capacity_reached')),
  body_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
    'pending', 'sending', 'succeeded', 'failed_retry', 'dead_letter')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at TEXT,
  last_status INTEGER,
  last_error_code TEXT,
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, run_id, endpoint_id)
);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_tenant_status
  ON webhook_deliveries(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_occasion
  ON webhook_deliveries(occasion_id);

CREATE TABLE IF NOT EXISTS webhook_audit_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  subject_kind TEXT NOT NULL CHECK (subject_kind IN ('endpoint', 'delivery')),
  subject_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'endpoint_created', 'endpoint_enabled', 'endpoint_disabled',
    'endpoint_rotated', 'delivery_succeeded', 'delivery_failed',
    'delivery_dead_letter', 'delivery_refused')),
  actor_id TEXT NOT NULL,
  -- Status codes, versions and hash prefixes only. Never a body,
  -- a secret, a URL query, or payload values.
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_webhook_audit_tenant_subject
  ON webhook_audit_log(tenant_id, subject_id, seq);
CREATE INDEX IF NOT EXISTS idx_webhook_audit_tenant_created
  ON webhook_audit_log(tenant_id, created_at);
