# Security

**Current state:** release `3.0.0-beta.1` (final-head CI + live health are the proof, recorded at push), migrations
`000`–`055` (next free `056`); full nonce CSP (`src/lib/shared/csp.ts` + `src/middleware.ts`,
`tests/csp-nonce.test.ts`: script-src nonce + strict-dynamic, no
unsafe-inline/eval in production; style-src unsafe-inline is the one
pinned exception); account authority, team workspaces, link-lifetime
enforcement, AI phrasing and the deterministic `AGENT_TOOLS` core ship
default-ON (explicit `off`/`0`/`false` rolls each back; agent
proposer/approval/analytics routes 404 while `AGENT_TOOLS` is off);
still OFF: access lock enforcing stages and Better Auth providers;
`AGENT_AUTOMATION` ships default-ON, rule-gated, explicit-off rollback
(nothing is sent automatically; drafts wait for organizer approval);
MCP unexposed with every
`tools/call` refused; Sentry DSN unset. The control
table below was written for v2.28 + Phase 2 §1 (2026-12-05) and remains
the record for those controls; where it names old surfaces (a separate
check-in page — now only a redirect to the one door at `/door?event=<id>`),
current code wins. This file states what is protected, how, and what is
still open — it does not claim what it cannot prove. For the architecture
decisions behind these controls, see `ARCHITECTURE.md`.

**Access lock:** built (registration, private draft, per-event publish
pass, manual activation, operator step-up) behind `ACCESS_LOCK_MODE`,
which is **off** in production — no price or lock walls are live.
Enforcing it is forbidden until the grandfather backfill has run and the
operator passkey gate verifies (`src/lib/shared/access-mode.ts`).

**Current-state honesty (finishing pass):** RSVP is settled case-based:
instant confirmation by default, an approval queue only as an organizer
opt-in (general link with limited capacity, controlled lists, VIP/paid
entry, or a couple wanting review); named/private-link guests are always
instant. The door PIN travels only in the `x-door-pin` header — the
query-string fallback is removed. Email is fail-closed with no sender
configured (no domain/sender decision yet, no email journey claimed).
Webhook delivery fails closed when `WEBHOOK_MASTER_KEY` is unset,
short or whitespace-only; whether it is set in production was not verified in this docs
pass, so no live webhook delivery is claimed. MCP has no exposure: no
endpoint or transport, every `tools/call` refused. The axe accessibility
gate is manual-local only (`npm run test:a11y`, 17/17 EN/AR 390 on
2026-12-28); no axe step is in `ci.yml` — the exact pending diff is
`docs/ci-workflow-pending.md`, blocked on workflow-push permission —
so it is not a CI gate and no CI claim is made. Guest-token HIGH
is narrowed, not closed (migration 052 derivation; legacy plaintext
rows/backups and the operator backfill/soak/contract/backup rotation
remain). Studio publish is idempotent by migration 054
(`054-studio-create-operation.sql`): the device draft carries a draftId,
the server stores only an account-scoped hash of it, and a retry replays
the same occasion instead of minting a duplicate. A silent-failure sweep
(48 files, finishing lanes) made load/save failures surface honestly
instead of reading as empty or saved; it is local work until the final
push, its CI and live verification.

## Auth model (current — account-based organizer)

Organizer access is account-based by design: one account, all their
events in one place, team members on their own independent accounts
with per-member permissions set by the organizer. There is **no
secret management link as a permission mechanism** in the target model —
no standing back door, no parallel authority. Enforcement is built
behind `ORGANIZER_ACCOUNT_AUTHORITY`, **default-on** since activate
slice A (2026-12-17; explicit `off`/`0`/`false` is the rollback): a
legacy UNOWNED event is still reached by its per-event secret until
claimed, exchanged once into an HttpOnly cookie; when saved into an account, the legacy
secret/recovery/helper retire in one transaction and account + team
roles are the only organizer authority. Any legacy migration or
recovery path is explicit, time-bound and audited. Guest invitation
links and the door-team credential are separate things on their own
nature and stay in both models. Guests never see price, lock or
registration; nothing is ever sent automatically.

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
| Host secret | 256-bit random, SHA-256 stored, constant-time compare; regenerating kills the old link immediately. Provisioning a first secret requires proof of ownership (owning account session or legacy recovery code; demo explore excepted) — knowing the event id proves nothing. Provision/regenerate/recover are CAS conditional UPDATEs: concurrent calls have exactly one winner, losers are rejected, never handed a dead secret. A legacy event with no proof left (no owner, no recovery code, no secret) is recovered only by the operator break-glass route (operator session + CSRF + fresh step-up + typed reason, both audit trails, secret + fresh recovery code issued once, nothing sent automatically); an event with any proof path is refused there. | `tests/host-auth.test.ts`, `tests/close-secA-door-host-secret.test.ts`, `tests/design2-security-operator-recovery-backup.test.ts` |
| Recovery code | 12 chars, unambiguous alphabet, SHA-256 stored; using it provisions a fresh host secret and kills the old link. | `tests/host-recovery.test.ts` |
| Helper | Own revocable secret; cannot manage helpers, recover, or regenerate the host secret. Revoking kills only the helper. | `tests/host-recovery.test.ts` |
| Door PIN | New PINs stored as salted scrypt `scrypt-pin$v1$…` (recovery6); legacy `sha256:<hex>`/plaintext rows still verify at the door and upgrade in place on first successful verify (CAS, best-effort — a live night never breaks). Never serialised — `publicEvent()` is the choke point for every response. Wrong-PIN attempts on the two PIN-gated read endpoints (`/api/checkin/guests`, `/api/checkin/still-outside`) spend a shared fail-closed `doorPin` budget (10/min per event + identity, S-8 / P2-1, Phase 2 §1); only failures spend it, so the door's correct-PIN 3 s poll can never lock the real door team out. | `tests/v251.test.ts`, live probe 45/45, `tests/door-pin-rate-limit.test.ts` |
| Door credential | Independent 256-bit per-event credential, SHA-256 stored, host-only create/rotate/revoke (Settings → Access → Door link; shown once, travels in the link fragment, sent as `x-door-credential` header or per-entry in sync bodies). Mandatory on every door API for real events (guest list, manual, walk-in, sync, still-outside, event-scoped picker), PIN or no PIN — the event id travels in public guest links and is not a credential. A set door PIN is an additional factor. Demo door exempt (public sample data). Existing events fail closed until the host creates a door link. The logical backup carries the credential hash on the events row (never the raw credential); a pre-036 backup restores fail-closed. | `tests/close-secA-door-host-secret.test.ts`, `tests/design2-security-operator-recovery-backup.test.ts` |
| Guest credentials at rest | Derived, never stored usable (migration 052, phase 1): token/entry code recompute from guest id + version counters + operator pepper (`GUEST_TOKEN_PEPPER`, env only); DB holds SHA-256/HMAC lookup hashes. Legacy plaintext rows verify during transition until phase-2 contract — HIGH narrowed, not closed; operator gate is the counts-only `scripts/backfill-guest-credentials.ts --check` (docs/adr-guest-credential-derivation.md). | `tests/guest-credential-derivation.test.ts`, `tests/guest-credential-readiness.test.ts` |
| Entry code | Unguessable, unique per guest, event-scoped; the door page rejects other events' codes. QR entry by entry code is the guest's own credential, separate from the door credential. | `tests/checkin.test.ts` |
| Booking atomicity | Conditional UPDATEs + UNIQUE(`bookings.seat_id`); 24 parallel processes → exactly 1 winner. | `npm run test:concurrency` |
| Input validation | zod on every mutation body; `sanitize.ts` strips markup; every SQL query is parameterised. | `tests/validation.test.ts`, `tests/injection.test.ts` (SQL injection impossible — proven by test) |
| Host accounts | Optional, additive (v2.11): email + scrypt password, opaque DB sessions (30-day, sliding), httpOnly `si_session` cookie + double-submit CSRF, RBAC matrix (`EVENT_PERMISSIONS`). Saving into an account never retires the management link, recovery code or helper. Password reset via the no-email bridge (documented as weaker). | `tests/host-accounts.test.ts`, `tests/auth-matrix.test.ts` |
| Rate limiting | Postgres atomic counters (`rate_limit_counters`, one `INSERT … ON CONFLICT … RETURNING` claim per check, v2.9; BIGINT `window_start` since v2.9.1); booking 20/min, check-in 60/min, import 10/min, read 120/min, auth 10/min, authEvent 5/min, doorPin 10/min (S-8), resendEvent 10/min per event (S-9, second tier after the per-credential authEvent pre-limit); 429 + `Retry-After`. Abuse-sensitive presets fail closed on DB outage; import/read fall back to in-memory. The dead `rate_limit_hits` table's drop (migration 006, S-11) is written and tested in the tree; its push waits on coordinator sequencing (shared files, see `ARCHITECTURE.md`). | `tests/rate-limit-v28.test.ts`, `tests/rate-limit-spoof.test.ts`, `tests/door-pin-rate-limit.test.ts`, `tests/invite-resend-rate-limit.test.ts` |
| Demo-reset cron auth | `CRON_SECRET` Bearer <redacted> compared with `crypto.timingSafeEqual`, never `===` (S-12 / P2-6, Phase 2 §1); an unset secret never matches, and a cron-authenticated reset is never rate-limited. | `tests/demo-reset-auth.test.ts` |
| Event-list privacy | Anonymous callers see the demo event only (v2.13); a signed-in account sees the demo + the events it owns; a dead session cookie is treated as anonymous, never an error. | `tests/event-list-privacy.test.ts` |
| Booking race | Guest-row lock (`SELECT … FOR UPDATE` on Postgres, v2.15): party size + status are re-read inside the transaction, so a decline that just committed is never missed and a party count is never read stale. Proven on real PostgreSQL (SQLite/pg-mem cannot prove row-lock races) by `npm run test:pg-race`, wired as the CI `pg-race` job; the script refuses any non-localhost `DATABASE_URL`. | `tests/booking-party-race.test.ts`, `scripts/pg-race-booking.ts` |
| Better Auth (staged) | Better Auth 1.7.30 in the product's own DB (migration 034) behind `AUTH_BETTER_ENABLED`, **off** in production: handler/status answer 404 while off, legacy sign-in untouched, no auto-link by unverified email ever, operator passkey gate refuses below 2 enrolled passkeys. | `tests/auth-better.test.ts` |
| Atomic event creation | Event + venue + seats + host secret + recovery code are created in one transaction (v2.16); a failed save into the account answers 201 with the secret + `claimed: false` + warning, never a bare 500. | `tests/event-creation-atomicity.test.ts` |
| CSV export | Formula-leading cells are neutralised OWASP-style (single-quote prefix; `+`/numbers/phones preserved, v2.16.2), so a guest name can never run as a formula when the host opens the export. | `tests/csv-injection.test.ts` |
| Referrer-Policy | `no-referrer` on every response (v2.15.1): the dashboard URL itself is a credential (`?host=`), and no referrer may leak it to another origin. | `tests/host-secret-url-leak.test.ts` |
| Log redaction | Host secrets / tokens in logged URLs and messages are replaced with `[REDACTED]` before the log line is written (v2.15.2) — a backstop, not a licence to log secrets. | `tests/log-redaction.test.ts` |
| Migration lock | Concurrent migration runs serialise on a Postgres advisory lock (`pg_advisory_xact_lock`, v2.14.1); cross-event FK constraints (migration 010, v2.14) make a cross-event booking structurally impossible. | `tests/migration-lock.test.ts`, `tests/migrations.test.ts` |
| Audit trail | `audit_log` for sensitive ops (secret regeneration, recovery use, helper create/revoke, event delete, settings changes, deadline moves, door-PIN changes, demo reset); host-readable per event. | `tests/audit.test.ts` |
| Account data export + erasure | Owner-session + CSRF + fresh password confirmation; no account-id parameter (IDOR impossible by construction); credential columns allowlisted out and JSON blobs scrubbed, proven against planted secrets; export/request/cancel audit-logged with counts only (migration 038). Erasure execution is operator-queued, never automatic: request -> operator review (typed reason, blockers refuse approval) -> execute (step-up + ERASE confirm, one transaction, owned-data-only cascade, account anonymised to a tombstone, idempotent, both audit trails; migration 039). Support break-glass D8: per-event read-only counts grant, 60-minute ceiling, expiry/revoke at use, both trails. Detail in `docs/account-data-erasure.md`. | `tests/account-data-export-erasure.test.ts`, `tests/operator-erasure-support.test.ts`, `tests/stranger-alone-journey.test.ts` |
| Tombstones | Deleted events/guests answer 410 with a reason, not a silent 404 — and a deleted event's old links cannot be reused to probe. | `tests/tombstone.test.ts`, `tests/delete-event.test.ts` |
| Demo isolation | The demo event is the only public explore target; `DEMO_EVENT_ID` is the only id with explore-mode access. | `tests/demo-explore.test.ts` |
| Host secret out of URL | Old `?host=` links exchange once (`POST /api/events/[id]/host-exchange`) for a signed, expiring HttpOnly cookie (`si_host_access`, Secure on https/production, SameSite=Lax, 7 days, renewable, DELETE clears); the client scrubs `?host=` via `history.replaceState` and stops appending it to API calls. The cookie MAC is bound to the current stored secret hash, so regenerating the host secret (or removing the helper) revokes every outstanding cookie at once. Cookie-auth mutations require CSRF double-submit. The `?host=` path remains as the exchange/fallback for old links. | `tests/close-secB.test.ts` |
| Password reset single-use | Conditional UPDATE on `reset_code_hash` (`changes = 1` wins): concurrent double-resets land exactly one password, and only the winner revokes sessions. | `tests/close-secB.test.ts` |
| Team invite proof | Team workspaces default-on. Invite accept = possession of the 256-bit single-use expiring token the host handed over themselves (nothing sent automatically) plus, for a bound invite, a signed-in account matching the bound email — that proves control for this invite. No email-verified gate: password registration has no verification flow, so the old gate made invites un-acceptable; acceptance does not mark the mailbox verified. Wrong bound email is a flat 404 and does not consume the invite; revocation/rank/expiry discipline unchanged. Mitigation (recovery6): owner/admin member list marks seats whose email was never verified, so an impostor seat is visible and removable; accept re-checks the creator still holds invite power inside the claim transaction. Real mailbox verification stays gated on an approved sender/domain — never faked. | `tests/close-secB.test.ts`, `tests/activate-account-team-default.test.ts` |
| Upload body bounds | Photo upload and JSON bodies are size-capped BEFORE buffering: Content-Length over cap rejects without reading, chunked bodies are cut off mid-stream; photo magic bytes must match the declared MIME and EXIF is stripped. | `tests/close-secB.test.ts`, `tests/venue-photo-upload.test.ts` |
| CI supply chain | Workflows declare `permissions: contents: read` (top-level + per job), actions pinned to full commit SHAs (oasdiff included), checkout `persist-credentials: false`; CodeQL + Dependabot files are in the repo. Private-repo CodeQL results need GitHub Advanced Security; secret scanning/push protection are repo settings, checked by the operator. | `.github/workflows/` |
| Account authority (default ON) | `ORGANIZER_ACCOUNT_AUTHORITY` unset = on: organizer account + team roles are the only organizer authority; anonymous creation refused; no new host secret/recovery/helper secret issued in any flow (create, duplicate incl. demo, helper, recover, host-secret); legacy secret's one job is proving ownership when saving into an account, then secret + recovery + helper retire in one transaction; unowned legacy events keep their secret until saved into an account (nobody locked out mid-migration). Explicit `off`/`0`/`false` rolls back; retired secrets stay retired. Guest links and door credential untouched. | `tests/activate-account-team-default.test.ts`, `tests/account-based-entry.test.ts` |
| Health endpoint | `GET /api/health` is public and data-free: status word, DB boolean, short deployed commit only when the platform reports a well-formed SHA. Probe errors are discarded (never serialised — they can carry connection details); no-store; memory-first rate limit. | `tests/health.test.ts` |
| Permissions revocation | Team role rank discipline: a viewer cannot download guest data or entry codes; removing a member revokes access immediately (no surviving session path); rank changes are constrained so an admin cannot escalate past their own rank. Team surfaces are default-on (`TEAM_WORKSPACES` unset = on; explicit off rolls back to 404s). | `tests/team-workspaces.test.ts`, `tests/team-wiring.test.ts`, `tests/security-isolation-engb.test.ts` |
| Cross-account isolation | One account cannot read, resurrect or take over another account's data: a deleted guest of another account cannot be restored to obtain its invite token/entry code/phone (guest-restore IDOR closed); guest tokens are hashed in rate-limit keys so keys never carry a usable credential. | `tests/security-isolation-engb.test.ts`, `tests/event-list-privacy.test.ts` |
| Structured logging | JSON logs with request id, route, code, latency — no secrets, passwords, tokens or PINs are ever logged. | `tests/api-contract.test.ts` |

## What is NOT yet protected (open, by decision)

- **Legacy management links still forward authority until saved into an account.**
  Account authority is default-on, but a legacy UNOWNED event is
  still managed by its per-event management link until its host
  saves it into an account (then the secret retires in the same
  transaction): anyone who HAS that link can manage that event.
  Mitigations: secret exchanged out of the URL into an HttpOnly
  cookie (below), recovery code, audit trail. No new secret is
  issued in any flow; this stays named, not hidden.
- **CSRF protection covers cookie-auth mutations** (double-submit):
  account session and the host-access cookie both require it. The
  legacy `?host=` exchange/fallback for old links is the remaining
  URL-credential path.
- **Rate-limit residuals (audited 2026-12-03, fixed v2.9):** the auth
  + authEvent presets now exist, GET routes are limited by the read
  preset (120/min), and the check is a single atomic statement — the
  old three-statement off-by-1–2 gap is gone. What remains by design:
  import/read fall back to a per-instance in-memory limiter during a
  DB outage (fail-open, so the public site stays readable), and
  per-IP exactness cannot be proven from this VM (the egress
  rotates source IPs) — event/account-scoped buckets are the
  live-provable ones.
- **Check-in PIN oracle — closed.** A failed door PIN on
  `POST /api/checkin` spends the same fail-closed `doorPin` budget
  (10/min per event + identity, shared scope with the PIN-gated read
  endpoints), so all PIN oracles share one budget; the door
  credential is additionally mandatory on door APIs for real events.
- **No alerting vendor yet — deferred by Shady's decision.**
  Structured logs + `GET /api/health` (liveness/DB boolean + short
  commit). Sentry wiring exists (`src/lib/sentry.ts`, scrubbed,
  server-only, no SDK dependency) and is OFF with no DSN set;
  Shady deferred the Sentry account/DSN, branch protection and the
  free uptime monitor on `/api/health` himself on 2026-12-15
  ("after we finish development") — do not raise them before then,
  and do not present any of them as live. Owner when resumed:
  Shady (operator) receives alerts, devops engineer maintains the
  setup (`docs/observability-setup.md`).
- **Secrets in URLs (residual).** Old `?host=` links still exchange
  once for the HttpOnly host-access cookie and the client scrubs the
  URL; `Referrer-Policy: no-referrer` and log redaction are the
  backstops. The account-authority flip removes new management links
  entirely.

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
   id after verification (see `src/features/events/demo.ts`
   `SCRATCH_CLEANUP_IDS` — never time cutoffs).

## Reporting a vulnerability

Tell Shady directly (this is a one-person product with no security
mailbox). Do not open a public issue with exploit details.
