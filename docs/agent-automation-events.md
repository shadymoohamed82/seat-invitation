# Event-driven automation — domain events, outbox, deterministic rules

Status: **activated (S5)**. `AGENT_AUTOMATION` is ON by default
(unset or exact `on` engages; explicit `off`/`0`/`false` is the
rollback, a typo reads off — the `AGENT_TOOLS` precedent).
Activation was safe only with all operating requirements in
place, and S5 completed them: action port, worker scheduling,
organizer surface, erasure/backup joining. The load-bearing
condition is **rule-gated emit**: with no enabled rule for a
trigger, a domain mutation records nothing — no outbox row, no
guest id stored, no write cost on guest-facing paths for
organizers who never opted in. Migrations `000`–`050`.

## What exists (`src/lib/automation/`, behind `index.ts`)

- `agent-events-types.ts` — domain-event envelope, outbox record,
  rule, run, approval, audit, the action port, typed errors.
- `agent-events-catalog.ts` — the flag, the v1 event catalog
  (`event.created`, `event.published`, `guest.rsvp_confirmed`,
  `guest.rsvp_declined`, `guest.checked_in`,
  `seating.capacity_reached`, plus the system-derived
  `reminder.awaiting_reply` / `approvals_waiting` /
  `unseated_confirmed` / `door_not_ready`, migration 051) and
  validation. Reminder payloads are empty — occasion id only. Payloads are an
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
- `agent-events-emit.ts` — the emit-point contract: explicit
  off returns `{ emitted: false, reason: "disabled" }` before
  validating or touching the database; enabled validates
  against the catalog, then the opt-in gate — no enabled rule
  for the trigger returns `reason: "no_rule"` and records
  nothing. With a matching rule it ingests idempotently,
  throwing on a producer bug rather than silently dropping
  promised work. Emit never evaluates rules, executes, or sends.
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
- `agent-events-worker.ts` — one bounded sweep
  (`runAutomationWorkerOnce`). Explicit off returns a disabled
  summary without touching store or port; enabled recovers stale
  claims, then claims/evaluates/executes one batch and reports
  counts including standing dead letters. `tenantId` scopes a
  sweep to one organizer. Scheduling (S5): opening the room (S6: `/prepared`, was `/automation`)
  sweeps that tenant's due work (bounded 25) and run-now does the
  same explicitly; a daily all-tenant backstop rides the
  existing demo-reset cron best-effort (no second cron entry,
  credential handling untouched).
- `automation-port.ts` + `migrations/049-automation-inbox.sql` —
  the action port. `organizer_task`/`draft_message` become one
  `automation_inbox` row (UNIQUE tenant+idempotency key; no
  recipient, no body column — a draft names template + channel
  and the organizer sends personally). Occasion ownership is
  re-verified at execution (not owned = permanent dead-letter;
  closes the emit-before-owner-claim caveat). `propose_tool`
  goes through the approval-gated proposer allowlist
  (`proposeAgentTask`); a refusal dead-letters permanently.
- `automation-service.ts` + `/api/automation` + `/prepared` (S6 room; `/automation` redirects there, webhooks in Settings → Integrations) —
  the organizer surface: preset rule creation (six triggers ×
  reminder/draft, optional ask-me-first approval capability),
  pause/resume kill switch, waiting approvals decided by exact
  binding hash, inbox triage, recent runs and dead letters in
  plain EN/AR. Session account is the tenant; explicit flag off
  answers 404 for page and API.
- `src/lib/webhooks/` + `migrations/050-webhook-delivery.sql` —
  approved-body webhook delivery (S5b). A `webhook_delivery`
  rule always waits for human approval; approving pins the exact
  body hash on the delivery row, and the sweep makes one attempt
  per run claim after re-validating `webhookDeliveryDecision`
  (endpoint enabled, endpoint safe, approval bound to the pinned
  hash and fresh within 24h). The body is ids/counts only,
  rebuilt deterministically from the outbox record — there is no
  body column and no secret column: the per-endpoint signing
  secret is `HMAC(WEBHOOK_MASTER_KEY, endpoint id + version)`,
  shown once at creation/rotation, rotation verifies
  current+previous. The sender resolves ALL DNS answers and
  refuses if any is private/loopback/link-local/CGNAT/reserved,
  then connects to the pinned IP with SNI/Host = hostname, TLS
  verified, redirects refused (3xx = permanent), 5s timeout,
  response body discarded (status only). Retry/dead-letter ride
  the existing run policy; the delivery id and body id are
  stable so receivers dedupe. No standing auto-fire
  subscription exists, and absent/short `WEBHOOK_MASTER_KEY`
  (operator step, never `CRON_SECRET`) fails closed with an
  honest line in the UI. Endpoints/deliveries join erasure
  (deleted by tenant/occasion, audit anonymised) and the backup
  inventory. Proven in `tests/s5b-webhook-delivery.test.ts`
  (injected resolver/fetcher, no real network).
- `agent-events-engine.ts` — the one path: flag → tenant/actor →
  catalog → idempotent outbox → deterministic rules → approval →
  action port → audit. It imports no domain function and no
  database; the injected port is its only exit.

## Safety properties (proven in `tests/agentic5-b-events.test.ts`
and `tests/agentic7-a-automation-durable.test.ts`; emit wiring in
`tests/agentic8-b-emit-wiring.test.ts`)

- **No automatic sending, ever.** There is no unattended send
  action kind; a send-shaped kind is refused at rule registration,
  not held for approval. The actions are `organizer_task`
  (internal), `draft_message` (template + channel, no recipient,
  no body — a human reviews and sends manually, outside this
  core), `propose_tool` (a proposal to the agent runtime, whose
  own flag, approval and business rules remain final) and
  `webhook_delivery` (S5b: posts the ids/counts body to the
  organizer's own endpoint only after a human approved that
  exact body within 24h; no auto-fire subscription). Approving
  a draft/task/proposal run never sends and never executes a
  tool; approving a webhook run authorizes that one delivery.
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

## Done since the core (S5) and what remains

Done: proactive reminder defaults (five visible, pausable
seeded rules; bounded state sweep deriving reminder.* moments;
awaiting-reply draft approval-gated; tests/reminder-defaults);
emit wiring (agentic8-b) with rule-gated recording;
action port (inbox + proposer allowlist, ownership re-verify);
worker scheduling (organizer sweep + daily cron backstop,
tenant-scoped, bounded); organizer surface EN/AR (rules,
approvals, runs, dead letters, inbox); erasure deletes
automation rows by tenant and by occasion (inbox included),
audit anonymised; backup inventory includes all five tables.
S5b: approved-body webhook delivery (above) — the operator
step that remains is setting `WEBHOOK_MASTER_KEY` in
production when the feature is switched on for organizers;
until then it fails closed and says so in the UI. Verify-state
honesty: last recorded production state (2026-12-18) was unset;
the finishing docs pass did not verify the current Vercel value,
so no live webhook delivery is claimed here — check the env
before claiming it.

Remaining, named with owners:

1. ~~**Webhook delivery**~~ — done in S5b (approved bodies only,
   ids/counts only, derived secrets, resolve-and-pin sender,
   organizer UI). Batch-window approval was rejected for v1
   (exact-body law); inbound webhooks are out of scope;
   delivery metering waits for final amounts (shape decided 2026-12-21).
2. **Entitlement metering** (owner: pricing/market slice). The
   checker exists (`src/lib/ops-entitlements.ts`: off/shadow/
   enforce, shrink-always-allowed, guest/door never see a lock,
   no invented price or limit). Counters storage and any
   commercial limit wait for final amounts (shape decided);
   automation rule counts are a named meter candidate.
3. **Retention window** for dispatched outbox/terminal runs
   beyond erasure: rows are ids/counts only and bounded by
   rule opt-in volume; a prune rides a future housekeeping
   slice when volume is real, not before.
4. **More event types / conditions**, each catalog-reviewed for
   PII before adding. Deliberately absent: guest-list, payment,
   credential, door-code and deletion events. `propose_tool`
   rule authoring stays engine-level; the UI presets are
   reminder/draft plus the one approved-webhook preset
   (newcomer choice diet).
