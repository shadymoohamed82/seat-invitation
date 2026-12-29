# Beta readiness — ranked blockers (REC-7C, 2026-12-29)

REC-7 snapshot: live head `8b2432bcd400`, CI #526 literal
completed/success, CodeQL #321 success, Vercel READY same sha,
EN/AR text-verified, /api/health commit verified (2026-12-29).
Product `3.0.0-beta.1`, OpenAPI `2.1.0`, MCP `0.1.0-prep`
unexposed, migrations `000`–`055` (next `056`). Current
head/CI/live truth lives on the project board, the CI run
record and /api/health; this page dates its snapshot. Verdict
**FIX-closer, not PASS** until the human lines below close.
Authoritative status: `docs/STATUS.md`.

Constants (settled, never re-ask): pricing deferred (live
amounts are test amounts, lock OFF, no payment taken/number),
providers/MCP/model execution OFF, email/webhook fail-closed,
no automatic sending, never touch `CRON_SECRET`, no test data
on live, RSVP instant-by-default case-based, Sentry/branch
protection/uptime deferred until development finishes.

## Proven at this head (evidence, not claims)

- REC-0..6 landed live in sequence (board REC-0..6); final-head
  CI literal success each phase, live EN/AR text checks.
- Backup/restore scratch drill re-run 2026-12-29:
  `BACKUP DRILL: PASS` (58 tables, 1,137 rows, restore+verify
  1,560 ms local SQLite; pg-mem emulator verified, not a PG
  RTO) — `docs/backup-drill.md`. CI also runs the drill +
  `pg-race` (real Postgres 16, booking/door races) per push.
- Axe manual-local 17/17 EN/AR 390 (2026-12-28) — **not a CI gate**; pending workflow diff blocked on workflow-push
  permission (`docs/ci-workflow-pending.md`).

## Launch-essential (beta with real organizers cannot start/charge without)

| # | Blocker | Owner / unblocker | Proof that closes it |
| --- | --- | --- | --- |
| B1 | Shady eyes/phone PASS on live head (rating zero until then) | Shady (human) | His verdict after walking organizer+guest on his phone EN/AR |
| B2 | Stranger-alone EN+AR + real-phone door camera/offline rehearsal (R8/R9, protocol ready, not run) | QA + door ops (humans) | `docs/stranger-alone-protocol.md` run recorded, hint=FAIL rule |
| B3 | First real organizer run (pilot event end-to-end) | Shady/coordinator + real organizer | One real occasion created→shared→RSVP→door, issues logged/fixed |
| B4 | Guest-token HIGH closure: operator backfill/soak/contract/backup rotation (migration 052 narrowed, not closed; R5) | Operator with pepper/DB access; counts-only `--check` gate first | `--check` clean counts + soak + contract + rotated backups, recorded |
| B5 | Neon restore drill (branch-from-timestamp, never run) + backup cadence actually taken (R7) | Neon account operator | Filled measurement table in `docs/backup-drill.md`, drill branch deleted same day |
| B6 | Domain + email sender (SPF/DKIM) — email fail-closed, no journey claimed (R6) | Shady decision (one question, sequenced) → backend implements | Real send/receive proof; until then no email claim |
| B7 | Pricing final + payment number/method (deferred; test amounts, lock OFF, R19/R3) | Shady after platform finished → costs recalculated | Approved amounts + payment-reference migration trigger + refund path re-verified |
| B8 | Screens CI seed failure + axe CI wiring (weekly job red since mig 052; R15) | Workflow-push permission (browser upload / scoped credential) | `docs/ci-workflow-pending.md` diff landed, screens dispatch green, axe step red-on-seeded-violation then green |
| B9 | Opening-storm / real-event load proof: k6 night-300 is a manual scenario, no CI job, no current recorded run, never "300 concurrent" | QA/backend, scratch only | Recorded night-300 run vs thresholds on scratch/staging, numbers in doc |

## Deferrable (named, owned, not beta-blocking)

| # | Item | Owner / unblocker | Proof / trigger |
| --- | --- | --- | --- |
| D1 | `WEBHOOK_MASTER_KEY` production set-state unverified; delivery fail-closed (R16) | Operator verify (names only) | Verified set-state recorded; no live delivery claimed before |
| D2 | R2 photo storage: no live bucket round-trip claimed | Shady/payment method at first paying organizer | Live PUT/GET/LIST/DELETE round-trip before real uploads |
| D3 | MCP/WebMCP exposure + agent model execution OFF (R18) | AI lane, checklist at one head | OAuth/PKCE/per-tool permission proof; deterministic tools already on |
| D4 | Better Auth providers / passkeys OFF | Domain first (B6) | Provider setup + tested sign-in journeys |
| D5 | Save-as-template restore vs absence; `/pricing` test amounts keep vs remove; growth first-touch consent (R17); teddy-vs-pill (R21, do not re-ask) | Shady, one at a time after B1 | His decision recorded, then implemented/proven |
| D6 | 3D hall real-photo fidelity / phone FPS / viewpoint (R10) | Hall-twin + QA + Shady eyes | Photo-vs-model comparison + phone FPS numbers |
| D7 | pg-race seat-race file (same-seat/expiry/tenant/swap-swap) local-scratch-proven, CI step unwired | Workflow permission (with B8) | Step in `pg-race` job, CI literal success |
| D8 | Sentry/branch-protection/uptime (R23), demo door PIN-less (R22, very end), organize-guests model decision, retention-purge implementation, guest self-service deletion design | Deferred by Shady / sequenced decisions | Only when their trigger arrives; never silently flipped |

## Honest limits

Local SQLite/pg-mem timings are not Neon RTO; lab load numbers
are not event proof; live text checks are not visual/mobile
proof; migration application in production is inferred from
deploy+health, not direct column proof. A row closes only
with its named proof at a pushed, CI-green, live-verified
head — or, for human rows, the human actually doing it.
