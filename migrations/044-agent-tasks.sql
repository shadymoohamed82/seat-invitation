-- 044-agent-tasks.sql — agentic durable store (slice B continuation).
--
-- ADDITIVE ONLY: three new tables, no existing row or column touched.
-- The AGENT_TOOLS flag stays OFF and no route calls the runtime yet,
-- so on a live database these tables simply exist, empty, until the
-- approval API/UI slice lands and the flag's operating requirements
-- are verified (docs/agentic-tools.md).
--
--   agent_tasks       — one proposed tool call: tenant, tool, risk,
--                       status, canonical input + result as JSON
--                       text, sha256 input hash, idempotency key.
--                       UNIQUE(tenant_id, tool_name, idempotency_key)
--                       is the durable idempotency anchor: a replayed
--                       proposal can never create a second task.
--   agent_approvals   — the human decision bound by sha256 to
--                       tenant + tool + exact input; expires, single
--                       use (consumed_at). Child of agent_tasks.
--   agent_audit_log   — append-only transitions, actor + hash only,
--                       NEVER input values, secrets, or results.
--                       No FK on task_id/tenant_id on purpose (the
--                       audit_log 038 precedent): the trail must
--                       survive task/account erasure, so a cascade
--                       here would destroy exactly the proof it
--                       exists to keep. Erasure anonymises by
--                       tenant, it never deletes audit rows.
--
-- tenant_id carries NO foreign key: the tenant is the account (or a
-- future workspace) that owns the work, and agent rows must not
-- block account erasure; tenant isolation is enforced in every
-- store query (src/lib/agent-store-db.ts), not by caller discipline.
-- event_id likewise has no FK (telemetry/audit precedent, 021):
-- a task about a since-deleted event stays readable as history.
--
-- Same statements on both stores (SQLite + Postgres): TEXT/CHECK/
-- REFERENCES/UNIQUE are valid in both, CREATE ... IF NOT EXISTS
-- keeps a re-run after a partial failure safe, and the runner
-- records this file's sha256 checksum on apply.
CREATE TABLE IF NOT EXISTS agent_tasks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  event_id TEXT,
  tool_name TEXT NOT NULL,
  risk TEXT NOT NULL CHECK (risk IN ('read', 'write', 'sensitive')),
  status TEXT NOT NULL CHECK (status IN (
    'pending_approval', 'approved', 'running', 'succeeded',
    'failed', 'rejected', 'expired', 'cancelled', 'interrupted')),
  input_json TEXT NOT NULL,
  input_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  requested_by TEXT NOT NULL,
  approval_id TEXT,
  result_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (tenant_id, tool_name, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_tenant_status
  ON agent_tasks(tenant_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_status
  ON agent_tasks(status, updated_at);

CREATE TABLE IF NOT EXISTS agent_approvals (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  tenant_id TEXT NOT NULL,
  binding_hash TEXT NOT NULL,
  requested_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  decided_by TEXT,
  decision TEXT NOT NULL CHECK (decision IN (
    'pending', 'approved', 'rejected', 'expired')),
  decided_at TEXT,
  consumed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_agent_approvals_tenant_task
  ON agent_approvals(tenant_id, task_id);
CREATE INDEX IF NOT EXISTS idx_agent_approvals_pending
  ON agent_approvals(tenant_id, decision, expires_at);

CREATE TABLE IF NOT EXISTS agent_audit_log (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  task_id TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'task_created', 'approval_requested', 'approval_approved',
    'approval_rejected', 'approval_expired', 'execution_started',
    'execution_succeeded', 'execution_failed', 'execution_denied',
    'idempotent_replay', 'task_cancelled', 'task_interrupted')),
  actor_id TEXT NOT NULL,
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('agent', 'human', 'system')),
  detail TEXT NOT NULL,
  created_at TEXT NOT NULL,
  -- Append order. Transitions of one task routinely share a
  -- millisecond, so created_at alone cannot order the trail; the
  -- store assigns seq = MAX(seq)+1 inside the INSERT statement.
  -- Concurrent appends on different instances may tie on seq —
  -- readers order by (seq, created_at, id) and a tie only blurs
  -- which of two simultaneous rows came first, never loses one.
  seq INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_agent_audit_tenant_task
  ON agent_audit_log(tenant_id, task_id, seq);
CREATE INDEX IF NOT EXISTS idx_agent_audit_tenant_created
  ON agent_audit_log(tenant_id, created_at);
