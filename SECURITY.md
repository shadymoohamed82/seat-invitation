# Security

**Current state:** v2.7. This file states what is protected, how, and
what is still open — it does not claim what it cannot prove. For the
architecture decisions behind these controls, see `ARCHITECTURE.md`;
for the auth proposal awaiting approval, see
`~/workspace/research_notes/architecture-round-20261203/proposals/host-accounts-auth.md`.

## Threat model (who we protect against)

- A stranger guessing a link, code or PIN to see or change an event.
- A guest reading or changing another guest's booking.
- A host's data leaking across events (tenant isolation).
- Abuse: booking floods, check-in floods, import floods, credential
  guessing.
- A leaked database backup handing out access.

Out of scope for this file: the hosting platform's own security
(Vercel/Neon), and physical device security at the door.

## Controls in place

| Control | How | Verified by |
|---|---|---|
| Host secret | 256-bit random, SHA-256 stored, constant-time compare; regenerating kills the old link immediately. | `tests/host-auth.test.ts` |
| Recovery code | 12 chars, unambiguous alphabet, SHA-256 stored; using it provisions a fresh host secret and kills the old link. | `tests/host-recovery.test.ts` |
| Deputy | Own revocable secret; cannot manage deputies, recover, or regenerate the host secret. Revoking kills only the deputy. | `tests/host-recovery.test.ts` |
| Door PIN | Stored as `sha256:<hex>` (v2.5.1); legacy plaintext rows accepted until the host next saves Settings. Never serialised — `publicEvent()` is the choke point for every response. | `tests/v251.test.ts`, live probe 45/45 |
| Entry code | Unguessable, unique per guest, event-scoped; the door page rejects other events' codes. The entry code IS the door credential (no host secret on the door device, by design — the offline outbox carries none). | `tests/checkin.test.ts` |
| Booking atomicity | Conditional UPDATEs + UNIQUE(`bookings.seat_id`); 24 parallel processes → exactly 1 winner. | `npm run test:concurrency` |
| Input validation | zod on every mutation body; `sanitize.ts` strips markup; every SQL query is parameterised. | `tests/validation.test.ts`, `tests/injection.test.ts` (SQL injection impossible — proven by test) |
| Rate limiting | Shared DB counters; booking 20/min, check-in 60/min, import 10/min; 429 + `Retry-After`. | Live probe (v2.5): exactly 60 then 429 |
| Audit trail | `audit_log` for sensitive ops (secret regeneration, recovery use, deputy create/revoke, event delete, settings changes, deadline moves, door-PIN changes, demo reset); host-readable per event. | `tests/audit.test.ts` |
| Tombstones | Deleted events/guests answer 410 with a reason, not a silent 404 — and a deleted event's old links cannot be reused to probe. | `tests/tombstone.test.ts`, `tests/delete-event.test.ts` |
| Demo isolation | The demo event is the only public explore target; `DEMO_EVENT_ID` is the only id with explore-mode access. | `tests/demo-explore.test.ts` |
| Structured logging | JSON logs with request id, route, code, latency — no secrets, passwords, tokens or PINs are ever logged. | `tests/api-contract.test.ts` |

## What is NOT yet protected (open, by decision)

- **No host accounts yet.** Access is per-event secret links: anyone
  who HAS a link can manage that event, and a forwarded link forwards
  the authority. The dashboard says so in plain language. Accounts +
  sessions + RBAC + CSRF are proposal 2 — awaiting Shady's approval.
  Until then, the mitigations are: recovery code, deputy, audit
  trail, and secret regeneration.
- **No CSRF protection on cookie-auth mutations** — there is no
  cookie auth yet (the secret travels in the URL query string), so
  there is nothing to forge against. CSRF arrives with accounts.
- **Rate-limit gaps (audited 2026-12-03):** no `auth` preset
  (recovery/host-secret guessing is limited only by the borrowed
  `booking`/`import` buckets), no rate limit on GET routes, the
  check is three statements (off by 1–2 at the boundary), and the
  in-memory fallback fails open per instance during a DB outage.
  Proposal 3 (Postgres atomic counters) fixes these — awaiting
  approval.
- **No monitoring/alerting vendor.** Structured logs only; Sentry is
  not wired (no account/DSN — see `ARCHITECTURE.md`).
- **Secrets in URLs.** The host secret travels in `?host=` — it can
  leak in referrers, logs and screenshots. This is the known cost of
  the capability-link model; accounts (proposal 2) move it into an
  `httpOnly` cookie.

## Rules for anyone changing this code

1. Never serialise a secret, PIN, recovery code or hash to a client.
   `publicEvent()` is the choke point — every new field on `Event`
   must pass through it, and every new route must prove it does not
   leak (add a test that fetches the route without a secret and
   asserts no secret-shaped value appears).
2. Never log a secret, token, PIN, password or recovery code.
3. Every new mutation route gets: zod validation, a rate-limit
   preset, and the host gate (or the guest-token gate) — in that
   order.
4. Every new sensitive operation writes an audit row.
5. Every error states WHAT / WHY / WHAT NEXT, with a registry code
   from `src/lib/error-codes.ts` — never a bare English string the
   frontend has to match on.
6. SQL stays parameterised. No string-built queries, ever — add an
   injection test if a new query shape appears.
7. No test data on the live DB. Scratch events are deleted by exact
   id after verification (see `src/lib/demo.ts`
   `SCRATCH_CLEANUP_IDS` — never time cutoffs).

## Reporting a vulnerability

Tell Shady directly (this is a one-person product with no security
mailbox). Do not open a public issue with exploit details.
