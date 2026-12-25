# Operational system — audit, verdict, and the missing pieces

Scope: background jobs, retries, dead-letter, outbox reliability,
webhooks, usage/entitlements, import/export, audit/monitoring.
Audited against the tree at head `3f4b189`. This round adds three
pure contract modules and this document; it wires nothing live,
flips no flag, and adds no dependency.

## What already exists (do not rebuild)

| Area | State in code | Verdict |
|---|---|---|
| Automation outbox | Migration `045` (rules/outbox/runs/audit) + `049` inbox, `src/lib/automation/*`: idempotent ingest `UNIQUE(tenant_id, idempotency_key)`, claim-as-lease (`dispatching` + `updated_at`), stale-claim recovery, bounded attempts (outbox 5, runs 1–5), deterministic exponential backoff capped at 1 h, `dead_letter` status, approval gate bound by hash, append-only audit with hashes only. Flag `AGENT_AUTOMATION` ON by default since S5 (rule-gated emit; explicit off rolls back). | Sound and activated. |
| Emit points | `agent-events-emit.ts` + domain helpers wired into create/publish/RSVP/check-in, flag-off no-op before any DB touch, transactional with the business write when on. | Sound. |
| Worker | `runAutomationWorkerOnce` — one bounded sweep, explicit-off zero summary, counts only, tenant-scopable. Scheduled since S5: organizer sweep on `/automation` read + run-now (own tenant, bounded 25), daily all-tenant backstop riding the demo-reset cron best-effort. | Done (S5). |
| Agent tasks | Migration `044`: durable tasks/approvals/audit, idempotency anchor, single-use expiring approvals. Flag OFF. | Sound. |
| Cron | Exactly one: daily demo reset (`vercel.json`), bearer-checked. Nothing else is scheduled. | By design so far. |
| Entitlement (publish) | `src/features/access/*`: passes, guest-cap tiers, activation codes, shadow/enforce lock modes, operator overview counts. | Sound; hybrid founding amounts approved 2026-12-22 then reopened same day (live test amounts only, pricing DEFERRED 2026-12-23 until the platform is finished), lock enforcement not flipped. |
| Storage quota | `src/lib/storage-quota.ts`: per-event + per-account photo-byte caps, operator alert thresholds, shrink-always-allowed. | Sound. |
| Import/export | Guest bulk import + undo, guest CSV, event export, account data export + erasure routes. | Present. |
| Audit | Event audit trail (`src/lib/audit.ts`, secret-scrubbed), agent audit, automation audit, operator audit route. | Sound. |
| Monitoring | Public minimal `/api/health`, operator-gated `/api/operator/metrics` (in-process counters, cost ledger), structured logger, Sentry prepare-only (DSN deferred by decision). | Adequate for pre-launch; alerting intentionally not armed. |
| Backup | `src/lib/backup*.ts`, backup-check + pg backup-drill scripts, `docs/backup-drill.md`. | Present. |
| Rate limiting | `src/lib/rate-limit.ts` across sensitive routes. | Present. |
| Check-in offline | `src/lib/checkin-queue.ts` + sync route (door-side queue). | Present; separate from server jobs. |

## What was genuinely missing (this round)

1. **Webhooks did not exist at all** — no signing, no verification,
   no endpoint safety; one comment mentioned a future provider
   webhook. → `src/lib/ops-webhooks.ts` (contract only, see laws).
2. **No general usage-limit checker** beyond publish passes and
   storage bytes — active events, team members, automation rules,
   webhook endpoints, AI calls per period each would have invented
   their own comparison/warning/grandfathering. →
   `src/lib/ops-entitlements.ts`.
3. **No shared job policy** outside automation — error
   classification, jitter, redrive rules, queue-health verdicts
   existed only implicitly inside the automation engine. →
   `src/lib/ops-jobs.ts`. Automation internals are untouched; its
   own backoff stays as is.

All three are pure and deterministic, zero new dependencies,
covered by `tests/ops-system.test.ts` (23 tests, written first).

### Laws baked into the new modules

- **No automatic sending, ever.** `ops-webhooks.ts` contains no
  network code and cannot send. Delivery (S5b,
  `src/lib/webhooks/`) is an automation run through the existing
  approval path, and `webhookDeliveryDecision` is the last gate
  re-validated at attempt time: explicitly enabled, SSRF-checked
  endpoint, and a human approval bound by sha256 to the exact
  body (pinned at approval), fresh within 24 h. The sender
  resolves-and-pins DNS (any private answer refuses), refuses
  redirects, and records status only. Signing is timestamped
  HMAC-SHA256 (`t=…,v1=…` over `<t>.<body>`), constant-time
  compare, 5-minute replay window, rotation by secret list.
  Payloads carry ids/counts only; PII-shaped keys are refused.
- **Guest/door never see a lock.** Usage checks for guest/door
  audiences always allow and return no numbers.
- **No invented plans or prices.** The checker takes `limit` from
  the caller; pricing shape is the hybrid (2026-12-21) with founding amounts approved 2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then; lock off.
  Mode defaults to `off` (never blocks, reports `wouldBlock`),
  `shadow` allows-and-reports, only `enforce` blocks growth.
  Shrinking is always allowed (grandfathering).
- **Dead letters are a human decision.** Redrive is human-only,
  bounded (3), cooled down (5 min). Jitter is seeded by the job's
  idempotency key (sha256), never `Math.random`, so replays and
  tests agree while different jobs spread out.

## Job-queue research verdict: adopt nothing now

Checked 2026-12-17 (licences/fit only; study, never copy):

- **pg-boss** — MIT, Node ≥22.12, PostgreSQL ≥13, queue in the
  database we already run, at-least-once delivery. Best fit *if* a
  general queue is ever needed: no new service, no per-job charge.
  But it would duplicate the automation outbox (idempotency, lease
  recovery, dead-letter, audit, approval) that already exists and
  is tenant-shaped. Adopting it now means two reliability cores.
- **BullMQ** — MIT core (Pro is commercial), Redis-first (v6 adds a
  PostgreSQL backend). Redis is a new always-on service to operate
  and pay for; per-tenant fairness (groups) is a paid Pro feature.
  Wrong cost shape for a free-tier platform.
- **Temporal** — MIT server/SDKs, but self-hosting means operating
  a cluster (persistence + visibility store + workers + upgrades);
  Cloud is usage-priced. Durable-workflow power we do not need:
  our flows are short, approval-gated, and already durable in our
  own tables.

**Verdict:** the existing outbox + worker contract is the queue.
Revisit pg-boss only if a second, non-automation job family with
real volume appears (e.g. bulk exports, media processing) — and
then as the engine for *that* family, not a replacement.

## Remaining gaps, prioritized (NOT done here)

1. ~~**Worker scheduling**~~ — done in S5 (organizer sweep +
   daily cron backstop, tenant-scoped, bounded; dead letters
   visible on `/automation`). See
   `docs/agent-automation-events.md`.
2. ~~**Webhook delivery wiring**~~ — done in S5b: endpoint
   storage with derived (never stored) secrets, organizer UI,
   resolve-and-pin sender, redirect refusal, attempts through
   the run retry policy, approved bodies only. Operator step:
   set `WEBHOOK_MASTER_KEY` to switch it on; absent/short, it
   fails closed. Production set-state was not verified in the
   finishing docs pass (last recorded 2026-12-18: unset) — no
   live delivery claimed until verified in Vercel.
3. **Usage metering storage** — counters per tenant/period for the
   meters in `ops-entitlements.ts`, plus a staged-flag registry
   entry before any mode is env-driven, and organizer-facing copy
   (EN/AR) once limits are a real commercial fact.
4. **Alerting** — Sentry DSN + uptime monitor remain deferred by
   Shady's decision until development finishes; queue-health
   verdicts (`assessQueueHealth`) are ready to feed an operator
   surface when that lands.
5. **Import/export at scale** — current routes are synchronous;
   very large guest files would want the job treatment above.
   No evidence of need yet; do not build ahead of it.
