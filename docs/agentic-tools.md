# Agentic tools — registry, approvals, audit, idempotency, durable persistence

Status: deterministic core **ON by default** since the activation
round 2026-12-17 (unset or exact `on` engages; explicit
`off`/`0`/`false` is the rollback; typo reads off and is named
ignored). The proposer and approval API/UI below are the only routes
into the runtime and answer 404 while explicitly off, as does the
owner analytics read. `AGENT_MODEL` stays off — ack + provider key
still required there (docs/agent-model-costs.md). Operating requirements
below are verified is not allowed.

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
  tenant. The three tables are in `BACKUP_TABLES` (53 tables).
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
  - `events.analyze` (read) — deterministic event analytics for one
    owned event, counts only; the same computation
    (`analyzeOwnedEvent`) backs the owner analytics read below.
  - `seating.analyze` (read) — deterministic seating intelligence,
    detailed with the evals bullet below.
  - `invitation.design-propose`, `venue.layout-propose`,
    `seating.propose` (write, human approval required,
    proposal-only) — design alternatives from the design studio,
    a hall layout from the organizer's description/counts
    (understood vs assumed named), and table placements for
    unassigned confirmed parties (sections + keep-apart honoured,
    parties never split). Approval authorizes generating the
    proposal; applying it stays with the organizer's Settings /
    hall builder / seating flow. Nothing applies, publishes or
    sends. `src/lib/agent-catalog.ts` is the one allowlist the
    brain, plan, proposer, approvals and MCP proposal manifest
    all derive from; input contracts live once in
    `src/lib/agent-proposal-contracts.ts`. Approval cards show
    the exact change (venue cards now render their tables/seats
    counts), expiry is judged at render so an open card stops
    offering Approve once expired, and a failed approvals load
    reads as an error (never stuck loading); the Prepared room
    shows one waiting heading, not two.
- `src/lib/agent-evals.ts` — golden scenarios (flag off, sensitive held,
  no self-approval, cross-tenant invisibility, business rules stand,
  idempotent replay). Any failure blocks enabling the flag.
  - `seating.analyze` (read) — deterministic seating intelligence
    for one owned event (`src/lib/shared/seating-intelligence.ts`,
    pure: no database, model, clock or random; same snapshot, same
    answer, same order). Findings: keep-apart / must-together /
    prefer-near / VIP-near-stage breaches (booked seats only,
    matching `evaluateSeatingRules`), wrong-hall seats and
    unassigned hall sections, per-hall capacity shortfall
    (confirmed/arrived guests only; free seats in one separated
    hall never cover the other), unassigned confirmed guests vs
    free seats, partial/split parties, group fragmentation (only
    when one table could have held the group), declined guests
    still seated, extra booked seats, stranded single seats and
    empty tables while guests wait. Every finding carries counts,
    table labels and guest ids plus a suggestion marked
    `requiresHumanAction: true, autoApply: false` — the tool never
    moves a guest; applying a suggestion stays with the existing
    assign/swap/bulk paths and their rules. No names, phones or
    codes: the input shape has nowhere to put them, and host-typed
    group labels are replaced with opaque `Group N` keys before
    analysis. The pure library is also exported from the seating
    feature index for a future organizer-facing panel (not built
    in this slice; no copy/i18n added).
- `src/lib/agent-approvals.ts` + `src/app/api/agent/approvals/` +
  `src/app/agent/approvals/` — the human approval surface (agentic3
  slice A). Flag off: both routes and the organizer page answer 404,
  exactly today's product. Flag on: only the signed-in account owner
  of the tenant (tenant = session account id, no account-id parameter)
  may list/decide; decide needs session + CSRF and is rate-limited on
  the strict preset. The list carries a plain-words summary of the
  exact input plus its binding hash, and decide must send that hash
  back (what-you-see-is-what-you-approve); a tool with no readable
  summary cannot be approved here, only rejected. Cross-tenant task
  ids read as not found; the requester can never approve their own
  task; expiry/single-use/stored-binding checks stay in the runtime.
  First list/decide per process runs `recoverInterrupted()` before
  accepting work, with `DbAgentStore` + `createDefaultAgentRegistry()`.
  Routes are declared `account` in the access inventory and excluded
  from OpenAPI: on by default since the activation round, they stay
  out of the spec because they are account-internal, not a public
  client contract (MCP Phase 0 decision, below). Proposer identity must differ from the owner account —
  an agent proposing as the owner id can never be self-approved.
- `src/lib/agent-proposer.ts` + `src/app/api/agent/propose/` — the
  deterministic organizer-assistant proposer (agentic4 slice A). No
  model runs: the signed-in owner posts a structured proposal
  (`toolName`, `input`, `idempotencyKey`; strict shape, session +
  CSRF, strict rate-limit preset) and gets back a pending approval
  with the same plain structured summary and binding hash the
  approval surface shows, plus its expiry. Flag off: 404, nothing
  created. The proposer identity is the fixed `organizer-assistant`
  actor, distinct from the owner, so the owner can decide without
  self-approval. Only allowlisted write tools that require human
  approval may be proposed (the catalog's proposable writes:
  rename + the three proposal tools); reads,
  sensitive tools, auto-approved writes and unknown tools are all
  refused with one 400, so proposing can only ever create a pending
  approval — it never executes and never sends. The event named in
  the input must belong to the session account before anything is
  created; a foreign or missing event answers 404 and leaves no
  task. Same key + same input replays the original task (200,
  `replayed: true`); same key + different input is a 409. Declared
  `account` in the access inventory and excluded from OpenAPI on the
  same account-internal ground as the approval routes. No page is added, so
  no copy/i18n or analytics route template is owed; an organizer UI
  that asks the assistant is still future work (below).

- `src/lib/agent-analytics.ts` + `src/app/api/agent/analytics/[eventId]/`
  — the owner-scoped analytics read (agentic6 slice C), closing the
  agentic5 not-done where the analytics panel was presentational
  only. `GET` with the signed-in owner's session (read-preset rate
  limit, like the approvals list; a safe GET needs no CSRF token —
  the propose/decide mutations keep theirs), tenant = session
  account, no account-id parameter, foreign ≡ missing 404, flag
  off 404. It returns the `events.analyze` result — the exact
  computation extracted as `analyzeOwnedEvent` in
  `src/lib/agent-tools.ts`, so ownership re-check and counts-only
  minimisation exist once — with the English agent-facing
  risk/suggestion messages stripped server-side; the panel
  re-words from kind + counts through the dictionary. This is the
  organizer reading their own event, not an agent execution: no
  task, approval or audit row is created for a page view, and
  nothing is sent or changed. `AnalyticsLoader` wires the panel
  to it: own events from `/api/auth/me`, most recent by default
  with a visible selector when there are several, no events = no
  section (no ghost; the page itself 404s while the flag is off).
  Existing i18n keys only. Declared `account` in the access
  inventory.
- **OpenAPI decision (agentic6 slice C, reason corrected MCP
  Phase 0):** the approval, proposer and analytics routes stay
  excluded from the spec (`scripts/openapi/exclusions.json`, one
  named reason each). The original ground — documenting routes
  that answer 404 while the flag was off would misrepresent
  availability — no longer holds: `AGENT_TOOLS` is on by default
  since the activation round and these routes work today. The
  standing ground is the one the team routes share: they are
  first-party account surfaces, not a public client contract, so
  the spec (the MCP exposure allowlist's input) does not advertise
  them. Documenting them would be a deliberate public-contract
  decision of its own, not a flag-flip rider.

## Safety properties (proven in `tests/agentic-a-tools.test.ts` +
`tests/agentic-b-durable.test.ts`, SQLite and pg-mem, and the approval
surface in `tests/agentic3-a-approval.test.ts`: flag-off 404s,
owner-only + CSRF, cross-tenant not-found, self-approve refused,
expired/tampered/single-use, approve executes the rename through the
handler, reject executes nothing, no blind approval, crash recovery
on first list; the analytics read in
`tests/agentic6-c-analytics-read.test.ts`: flag-off 404, anonymous
401, foreign ≡ missing 404, counts-only with no PII or messages,
no task created by reading, panel wiring with existing keys only;
and the proposer in `tests/agentic4-a-proposer.test.ts`:
flag-off 404 creates nothing, owner session + CSRF + strict rate
limit, assistant identity distinct from the owner, allowlisted
approval-gated writes only, foreign/missing event 404 with no task,
idempotent replay vs conflict, summary identical to the approval
surface, and the event untouched until the owner approves there)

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

## Not done

1. **Team-member approvers**: today only the account owner may
   approve. Letting team members approve (which roles, which tools)
   is still a product decision for the team-workspaces flag; until
   then a team member's session sees only their own tenant. A
   model-driven proposer, if one ever lands, must
   propose through this same allowlist — never around it.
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
