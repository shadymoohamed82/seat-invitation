# Agentic tools — registry, approvals, audit, idempotency, durable persistence

Status: implemented behind `AGENT_TOOLS`, **off by default**. Only the exact
string `on` engages it (unset/typo/wrong case = off, the team-mode
precedent). No route calls the runtime yet; flipping the flag before the
operating requirements below are verified is not allowed.

## What exists

- `src/lib/agent-types.ts` — tenant context, tool definition, task,
  approval, audit entry, typed errors.
- `src/lib/agent-registry.ts` — deny-by-default registry. Capabilities
  `send/delete/export/credential/payment/door/permission/secret/bulk`
  force `sensitive` risk; a tool cannot classify itself down. Duplicate
  or malformed names are refused at registration.
- `src/lib/agent-runtime.ts` — the one path to a domain function:
  flag → tenant → tool → validate → idempotency → approval → handler →
  audit. Sensitive tools always need a human approval; write tools need
  one unless they explicitly opt into `autoApproveWrite`; reads run.
  `recoverInterrupted()` is the startup crash-recovery entry point.
- `src/lib/agent-store.ts` — persistence contract + in-memory reference
  store with JSON snapshot/restore. Every read is tenant-scoped; a
  cross-tenant id reads as not found.
- `src/lib/agent-store-db.ts` + `migrations/044-agent-tasks.sql` — the
  durable adapter: `agent_tasks`, `agent_approvals`, `agent_audit_log`,
  each tenant-scoped, `UNIQUE(tenant_id, tool_name, idempotency_key)`
  as the idempotency anchor, indexes on `(tenant_id, status)` /
  `(tenant_id, task_id)`. Same SQL on SQLite and Postgres. Upserts
  refuse to overwrite another tenant's row or rewrite an approval
  binding; audit appends require the task to exist under the same
  tenant. The three tables are in `BACKUP_TABLES` (49 tables).
- `src/lib/agent-tools.ts` — the first real tools, registered by
  `createDefaultAgentRegistry()`. Tenant = the owning account id;
  every handler re-checks event ownership, and a foreign or missing
  event reads identically as not found.
  - `events.list` (read) — the account's own events (id, name, date).
    Never the demo, never anyone else's.
  - `events.stats` (read) — attendance counts for one owned event.
    Counts only: shortfalls are totals, never guest names.
  - `events.rename` (write, human approval required) — renames one
    owned event through `updateEventSettings`; its validation and
    audit remain final. Strict input shape, no extra fields.
- `src/lib/agent-evals.ts` — golden scenarios (flag off, sensitive held,
  no self-approval, cross-tenant invisibility, business rules stand,
  idempotent replay). Any failure blocks enabling the flag.

## Safety properties (proven in `tests/agentic-a-tools.test.ts` +
`tests/agentic-b-durable.test.ts`, SQLite and pg-mem)

- **Human approval for sensitive**: agents cannot approve, the requester
  cannot approve their own task, approvals expire (15 min default), are
  single-use, and are bound by sha256 to tenant + tool + exact input —
  a tampered or replayed approval executes nothing. The durable store
  additionally refuses to rewrite a stored binding at all.
- **No business-rule bypass**: approval authorizes asking the existing
  domain function; its denial (capacity, permissions, lifecycle) is the
  final answer and lands as a failed task, never an override.
- **Tenant isolation**: tasks, approvals, idempotency keys and audit are
  all tenant-scoped in the store, not by caller discipline.
- **Idempotency**: same tenant + tool + key + input replays the original
  task without re-running the handler; same key with different input is
  a conflict, refused. The durable UNIQUE anchor makes two concurrent
  proposals with one key produce exactly one task; the loser gets the
  typed conflict.
- **Audit**: every transition is recorded with actor and hash only —
  never input values, secrets, phones, tokens, or results. Append
  order is a store-assigned sequence (transitions share milliseconds).
- **No automatic sending**: `send` is a sensitive capability, so nothing
  is ever sent without a named human approving that exact payload. No
  sending tool is registered.
- **Crash honesty**: a task left `running` becomes `interrupted` on
  recovery (`AgentRuntime.recoverInterrupted`, conditional UPDATE per
  task so two recovering instances cannot both claim one) and is never
  silently re-run; a human decides.

## Not done — required before any flag flip

1. **Approval UI + API routes** with account/team permission checks
   (who may approve is a product decision), rate limits, and CSRF.
   The route slice must also call `recoverInterrupted()` at startup
   before accepting work, and construct the runtime with
   `DbAgentStore` + `createDefaultAgentRegistry()`.
2. **Retention/erasure**: agent tasks hold canonical inputs; they must
   join the account export/erasure paths (and a retention window)
   before real data flows. Audit rows survive erasure by design
   (no FK); erasure anonymises by tenant, never deletes the trail.
3. **More tools**, each with its own validation and risk review.
   Deliberately not registered: guest lists/PII, exports, sending,
   door/check-in, credentials, permissions, deletion, bulk anything.
4. **Multi-statement atomicity**: propose/decide write task, approval
   and audit as separate statements; a crash between them can leave
   e.g. a task without its audit row. Wrap the runtime transitions
   in one transaction (or an outbox) before real traffic.
5. MCP/SEO surfaces are separate slices and must go through this same
   runtime — never around it.
