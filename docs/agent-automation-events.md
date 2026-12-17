# Event-driven automation — domain events, outbox, deterministic rules

Status: core + durable outbox implemented behind `AGENT_AUTOMATION`,
**off by default** (base `36d19ca`, CI #319 green, brief-given;
migrations `000`–`045`, next free `046`). Only the exact string `on` engages it
(unset/typo/wrong case = off, the `AGENT_TOOLS` precedent). It is a
separate flag on purpose: enabling agent tools must never silently
enable automation. Domain emit points are wired (below) but the
flag is off, so every wired mutation behaves exactly as before;
no worker is scheduled and no route exists. The flag must not be
flipped before the operating requirements below are verified.

## What exists (`src/lib/automation/`, behind `index.ts`)

- `agent-events-types.ts` — domain-event envelope, outbox record,
  rule, run, approval, audit, the action port, typed errors.
- `agent-events-catalog.ts` — the flag, the v1 event catalog
  (`event.created`, `event.published`, `guest.rsvp_confirmed`,
  `guest.rsvp_declined`, `guest.checked_in`,
  `seating.capacity_reached`) and validation. Payloads are an
  allowlist of opaque ids and counts per type; a name, phone, email
  or entry code is refused at ingest, so guest PII cannot ride into
  the outbox, rules or audit.
- `agent-events-rules.ts` — declarative rules: trigger + up to 8 AND
  conditions over allowlisted payload fields + one action template.
  No code, no model, no clock/random in evaluation; order is
  priority, then rule id. Same event + same rules = same runs.
- `agent-events-store.ts` — persistence contract + in-memory
  reference store with snapshot/restore. Every read is tenant-scoped
  (cross-tenant id = not found); upserts refuse tenant/binding
  rewrites. The contract includes compare-and-swap transitions
  (the worker claim primitive), bounded due-lists, stale-claim
  listing and dead-letter listing.
- `agent-events-store-db.ts` + `migrations/045-automation-outbox.sql`
  — the durable store: `automation_rules` / `_outbox` / `_runs` /
  `_audit_log`, additive and idempotent, same SQL on SQLite and
  Postgres. Unique anchors on `(tenant, idempotency_key)` for
  outbox and runs; no tenant/occasion FKs (the 044 precedent, so
  erasure is never blocked); claims are single conditional UPDATEs,
  atomic across instances. The adapter honours the ambient
  transaction, so an emit inside a business transaction commits or
  rolls back with the business change.
- `agent-events-emit.ts` — the emit-point contract: flag off
  returns `{ emitted: false, reason: "disabled" }` before
  validating or touching the database (wiring a call site while
  off is zero behaviour change); flag on validates against the
  catalog and ingests idempotently, throwing on a producer bug
  rather than silently dropping promised work. Emit never
  evaluates rules, executes, or sends.
- `agent-events-domain.ts` — typed emit helpers per catalog type,
  wired into the real mutations inside their existing
  transactions, transition-only (first confirm / decline / entry;
  re-confirm, re-decline and duplicate scans emit nothing):
  `event.created` (creation orchestration — form, AI and hall
  create paths; tenant is the creating account, anonymous
  creation emits nothing), `event.published` (publish stamp),
  `guest.rsvp_confirmed` + `seating.capacity_reached` on the
  exact seat-cap crossing (confirmBooking), `guest.rsvp_declined`
  (declineInvitation, general-link declining household, walk-in
  decline), `guest.checked_in` (check-in first entry, walk-in
  admit / door-admits record). Tenant is the event's owner
  account; an unowned event has no tenant and emits nothing —
  never a guessed tenant. Deliberately NOT wired: event renamed
  (not in the catalog — adding a type is a catalog review),
  duplicate/demo-seed creation (no single transaction / no owner
  claim in scope), layout-restore re-confirm and host approval /
  VIP assign (not a guest RSVP transition).
- `agent-events-worker.ts` — the worker contract: one bounded
  sweep (`runAutomationWorkerOnce`). Flag off returns a disabled
  summary without touching store or port; flag on recovers stale
  claims, then claims/evaluates/executes one batch and reports
  counts including standing dead letters. No route, cron entry or
  secret handling exists in this slice.
- `agent-events-engine.ts` — the one path: flag → tenant/actor →
  catalog → idempotent outbox → deterministic rules → approval →
  action port → audit. It imports no domain function and no
  database; the injected port is its only exit.

## Safety properties (proven in `tests/agentic5-b-events.test.ts`
and `tests/agentic7-a-automation-durable.test.ts`; emit wiring in
`tests/agentic8-b-emit-wiring.test.ts`)

- **No automatic sending, ever.** There is no send action kind; a
  send-shaped kind is refused at rule registration, not held for
  approval. The only actions are `organizer_task` (internal),
  `draft_message` (template + channel, no recipient, no body — a
  human reviews and sends manually, outside this core) and
  `propose_tool` (a proposal to the agent runtime, whose own flag,
  approval and business rules remain final). Approving a run queues
  a draft/task/proposal; it never sends and never executes a tool.
- **Human approval for sensitive.** Capabilities from the agent
  registry's sensitive set (`send/delete/export/credential/payment/
  door/permission/secret/bulk`) force approval and cannot be
  classified down; `propose_tool` always waits. Approval is
  human-only, bound by sha256 to tenant+event+rule+exact action
  (the decider must send the binding hash back), expires (24h
  default), and is single-use per execution attempt chain.
- **Opt-in, persona-true.** No rule = nothing happens; a rule's
  `enabled` must be explicit; only a human of the owning tenant can
  author or toggle a rule (agents and system cannot), and agents
  cannot emit domain events. Disabling a rule is a kill switch: it
  also cancels that rule's already-queued runs at execution time.
  Turning the flag off stops queued work from executing.
- **Tenant isolation.** Rules, outbox, runs, idempotency keys and
  audit are tenant-scoped in the store; another tenant's rule never
  fires on an event, and cross-tenant runs read as not found.
- **Idempotency.** Ingest dedupes on tenant+key (same hash replays,
  different event conflicts). One run per (outbox record, rule)
  ever, with a deterministic id. The action port contract requires
  dedupe by the run's idempotency key, so a crash between the port
  committing and the run being marked succeeded replays safely.
- **Retries.** Deterministic exponential backoff (base × 2^(n−1),
  capped at 1h, no jitter), `maxAttempts` 1–5, permanent failures
  dead-letter immediately, exhausted runs dead-letter with the error
  code recorded. Dispatch is claimed (`pending → dispatching`)
  before evaluation: a poison record backs off (30s base, 5
  attempts) and dead-letters without blocking the queue, and
  `recoverStale` requeues both `dispatching` outbox claims and
  `running` runs a dead worker left past the lease, attempts
  preserved; nothing re-runs silently on restore. Overlapping
  sweeps divide work by claim — one dispatch, one execution —
  proven against the DB store, and the whole path (migration,
  emit, replay, approval, worker, audit order) is proven on both
  SQLite and the Postgres dialect (pg-mem).
- **Audit.** Every transition (rule, ingest/replay/dispatch, run,
  approval, execution, recovery) is recorded with actor and hashes
  only — never payload values, tool inputs, or secrets. Proposed
  tool inputs containing phone/email/token/secret/password/PIN/OTP/
  entry-code/credential keys are refused at rule registration.
- **No bypass.** The engine cannot call a domain function. A future
  `propose_tool` port must go through `AgentRuntime.propose` (and
  its allowlist/approval surface), never around it.

## Not done — required before any flag flip

1. **Emit-point wiring — done, flag off** (agentic8-b;
   `tests/agentic8-b-emit-wiring.test.ts`: flag-off zero writes,
   flag-on ingest/idempotent/tenant-isolated, rollback with the
   caller transaction). Remaining emit gaps are named above
   (renamed needs a catalog review; duplicate creation needs a
   single-transaction owner claim first). One caveat to close
   before a flip: `event.created` is emitted under the creating
   account inside the creation transaction while the owner claim
   lands post-commit — if that claim fails, an inert row
   references an occasion the account does not own, so the
   action port must re-verify ownership before acting.
2. **Action port implementations.** Organizer-task and draft
   creation through existing domain paths; `propose_tool` wired to
   the agent runtime proposer allowlist. Each needs its own risk
   review; a draft surface must make "you send this yourself"
   unmistakable in EN + AR.
3. **Worker scheduling.** A scheduled sweep calling
   `runAutomationWorkerOnce` (its authentication, per-tenant
   rate/cost caps, dead-letter visibility for the organizer). The
   claim/lease/batch contract exists; no cron or route does.
4. **Organizer surface.** Rule CRUD + run/approval/dead-letter
   list UI (EN + AR, persona worlds kept clean), reusing the
   approval binding-hash pattern. No page, copy or i18n exists yet.
5. **Retention/erasure.** Outbox payloads and run actions must
   join account export/erasure and a retention window before real
   data flows; audit survives anonymised by tenant, as with agent
   tasks. The 045 tables are in the backup inventory
   (`src/lib/backup-tables.ts`, the 044 precedent).
6. **More event types / conditions**, each catalog-reviewed for PII
   before adding. Deliberately absent: guest-list, payment,
   credential, door-code and deletion events.
