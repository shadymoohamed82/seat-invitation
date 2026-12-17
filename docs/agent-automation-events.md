# Event-driven automation — domain events, outbox, deterministic rules

Status: core implemented behind `AGENT_AUTOMATION`, **off by default**.
Only the exact string `on` engages it (unset/typo/wrong case = off, the
`AGENT_TOOLS` precedent). It is a separate flag on purpose: enabling
agent tools must never silently enable automation. Nothing emits
events, no worker runs, and no route exists yet — flipping the flag
today changes nothing in the product, and it must not be flipped
before the operating requirements below are verified.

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
  rewrites.
- `agent-events-engine.ts` — the one path: flag → tenant/actor →
  catalog → idempotent outbox → deterministic rules → approval →
  action port → audit. It imports no domain function and no
  database; the injected port is its only exit.

## Safety properties (proven in `tests/agentic5-b-events.test.ts`)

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
  code recorded. `recoverStale` requeues runs a dead worker left
  `running` past the lease, attempts preserved; nothing re-runs
  silently on restore.
- **Audit.** Every transition (rule, ingest/replay/dispatch, run,
  approval, execution, recovery) is recorded with actor and hashes
  only — never payload values, tool inputs, or secrets. Proposed
  tool inputs containing phone/email/token/secret/password/PIN/OTP/
  entry-code/credential keys are refused at rule registration.
- **No bypass.** The engine cannot call a domain function. A future
  `propose_tool` port must go through `AgentRuntime.propose` (and
  its allowlist/approval surface), never around it.

## Not done — required before any flag flip

1. **Durable outbox.** A DB adapter + migration (rules, outbox,
   runs, audit; unique anchors on tenant+idempotency keys), with
   event emission written in the *same transaction* as the business
   change at each emit point (RSVP, check-in, publish, capacity).
   Until then this is a contract + reference store only.
2. **Action port implementations.** Organizer-task and draft
   creation through existing domain paths; `propose_tool` wired to
   the agent runtime proposer allowlist. Each needs its own risk
   review; a draft surface must make "you send this yourself"
   unmistakable in EN + AR.
3. **Worker.** A scheduled sweep calling `processDue` +
   `recoverStale` (lease/claim semantics for concurrent workers,
   rate/cost caps per tenant, dead-letter visibility for the
   organizer). No cron exists in this slice.
4. **Organizer surface.** Rule CRUD + run/approval list UI (EN + AR,
   persona worlds kept clean), reusing the approval binding-hash
   pattern. No page, copy or i18n exists yet.
5. **Retention/erasure.** Outbox payloads and run actions must join
   account export/erasure and a retention window before real data
   flows; audit survives anonymised by tenant, as with agent tasks.
6. **More event types / conditions**, each catalog-reviewed for PII
   before adding. Deliberately absent: guest-list, payment,
   credential, door-code and deletion events.
