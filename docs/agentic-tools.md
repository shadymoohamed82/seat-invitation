# Agentic tools — slice A (registry, approvals, audit, idempotency, persistence)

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
- `src/lib/agent-store.ts` — persistence contract + in-memory reference
  store with JSON snapshot/restore. Every read is tenant-scoped; a
  cross-tenant id reads as not found.
- `src/lib/agent-evals.ts` — golden scenarios (flag off, sensitive held,
  no self-approval, cross-tenant invisibility, business rules stand,
  idempotent replay). Any failure blocks enabling the flag.

## Safety properties (proven in `tests/agentic-a-tools.test.ts`)

- **Human approval for sensitive**: agents cannot approve, the requester
  cannot approve their own task, approvals expire (15 min default), are
  single-use, and are bound by sha256 to tenant + tool + exact input —
  a tampered or replayed approval executes nothing.
- **No business-rule bypass**: approval authorizes asking the existing
  domain function; its denial (capacity, permissions, lifecycle) is the
  final answer and lands as a failed task, never an override.
- **Tenant isolation**: tasks, approvals, idempotency keys and audit are
  all tenant-scoped in the store, not by caller discipline.
- **Idempotency**: same tenant + tool + key + input replays the original
  task without re-running the handler; same key with different input is
  a conflict, refused.
- **Audit**: every transition is recorded with actor and hash only —
  never input values, secrets, phones, tokens, or results.
- **No automatic sending**: `send` is a sensitive capability, so nothing
  is ever sent without a named human approving that exact payload.
- **Crash honesty**: a task left `running` across a restore becomes
  `interrupted` and is never silently re-run; a human decides.

## Not done — required before any flag flip

1. **Durable store adapter + migration** (outside slice A ownership):
   tables `agent_tasks`, `agent_approvals`, `agent_audit_log`, each with
   `tenant_id`, a unique index on
   `(tenant_id, tool_name, idempotency_key)` for tasks, and indexes on
   `(tenant_id, status)` / `(tenant_id, task_id)`. The `AgentStore`
   interface is the contract; the in-memory store is for tests/evals.
2. **Real tool registrations** wrapping existing domain functions, each
   with its own validation and risk review. Slice A registers none in
   product code — deliberately, so nothing is reachable while off.
3. **Approval UI + API routes** with account/team permission checks
   (who may approve is a product decision), rate limits, and CSRF.
4. **Retention/erasure**: agent tasks hold inputs; they must join the
   account export/erasure paths before real data flows.
5. MCP/SEO surfaces are separate slices and must go through this same
   runtime — never around it.
