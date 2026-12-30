# Status — the one authoritative page

Seat Invitation is an Event Management & Operations Platform
(organizer → guest → venue → operations team), self-serve for
individuals, organizers, companies, conferences and venues. The
invitation is one module, not the boundary. One engine; hall,
seats, meals and QR are independent opt-ins (confirmation-only is
valid); account-based ownership/teams/tenant isolation, no secret
host link; guests need no account (shared + private links); RSVP
instant by default, approval queue organizer opt-in; nothing is
ever sent automatically.

This page is the single status/open-items source. Detail lives in
the linked docs; older readiness/audit pages are historical and
superseded where they disagree with this page. History is kept,
never deleted.

## Verified state — how to read it (never a copied head)

The current head is whatever the project board records at the last push, proven by final-head CI literal success + `/api/health` reporting the same commit — never copied into docs where it goes stale. The project board (`project-board.md`, coordinator-owned)
records each push with its commit, final-head CI literal result and
live verification; this page carries only what does not rot.

| Thing | Truth |
| --- | --- |
| Remote `main` / live head | Read from the project board + `/api/health` (same commit) at the moment you need it |
| Live | https://seat-invitation.vercel.app (EN/AR text-verified at each recorded push — not visual/mobile proof) |
| Push CI at head | final-head CI literal result recorded on the project board per push |
| Scheduled screens CI | run 52090184075 (2026-12-27) literal **failure** — seed step, see Open items |
| Product / API / MCP | `3.0.0-beta.1` / OpenAPI `2.1.0` / MCP `0.1.0-prep` unexposed (`docs/versioning.md`) |
| Migrations | `000`–`055`, next free `056` (`migrations/`) |
| Local `~/workspace/seat-invitation` | NOT a git repo, drifted — never push as-is; workers use pristine remote-head trees |

Live text checks are not visual proof. Verdict is **FIX-closer,
not PASS**, until Shady's eyes/phone pass and the human proof
lines below close.

## Deferred / OFF (settled — do not re-ask, do not flip)

Pricing (live amounts are test amounts, lock OFF, no payment
taken, no payment number), access lock, Better Auth providers,
Sentry/branch-protection/uptime, email (fail-closed, no sender),
webhooks (fail-closed; production `WEBHOOK_MASTER_KEY` set-state
unverified), R2 (not live without round-trip proof), MCP/WebMCP
exposure, agent model execution, demo door PIN-less (very end),
teddy-vs-pill (unanswered). No image generation. Constants:
security first, no automatic sending, never touch `CRON_SECRET`,
no test data on live, EN/AR purity, guest/door see no
price/lock/registration, no guest data in AI prompts.

## Open items (owner + proof; detail in linked docs)

1. **Screens CI seed failure + axe not CI-wired** — weekly job
   sets no `GUEST_TOKEN_PEPPER`; demo seeding fails closed since
   migration 052 (reproduced locally; seed passes with a scratch
   pepper). The exact pending `ci.yml` changes (scratch pepper for
   screens + lighthouse, unmasking the lighthouse seed's `|| true`,
   the `npm run test:a11y` axe step) are written out in
   `docs/ci-workflow-pending.md`; **none of them are in the tree's
   `ci.yml` yet — blocked on workflow-push permission** (browser
   upload or workflow-scoped credential). Axe stays manual-local
   (`npm run test:a11y`, 17/17 EN/AR 390 on 2026-12-28 incl.
   door runtime + organizer room), not a CI gate, and even wired
   into the screens job it would be weekly/manual, not a per-PR
   gate.
2. **Shady eyes/phone PASS** on the live head; stranger-alone and
   real-phone door rehearsals (`docs/stranger-alone-protocol.md`).
3. **Guest-token HIGH** narrowed, not closed: operator
   backfill/soak/contract/backup rotation, gated by the
   counts-only `scripts/backfill-guest-credentials.ts --check`
   (runbook in `docs/adr-guest-credential-derivation.md`).
4. **Neon restore drill + opening-storm load proof**
   (`docs/backup-drill.md`); lab numbers are not event proof.
5. **Domain + email sender** decision (Shady, one question when
   sequenced); email stays fail-closed until SPF/DKIM proof.
6. **Queued Shady decisions**, one at a time after his verdict:
   save-as-template restore vs permanent absence, displayed
   `/pricing` test amounts keep vs remove, manual-payment number
   (arms the payment-reference migration), growth first-touch
   consent.
7. Silent-failure honesty: finishing sweep landed in
   `1911fa57fe84` and REC-1..6 lanes kept sweeping per surface;
   remaining unswept surfaces are a named class, swept per lane
   with fail-first tests, never assumed clean.
8. **Beta blockers ranked** launch-essential vs deferrable with
   owner/unblocker/proof: `docs/beta-readiness.md` (REC-7C).

## Where detail lives

`README.md` (product + flags), `ARCHITECTURE.md`,
`SECURITY.md`, `DESIGN.md`, `DEPLOYMENT.md`, `CHANGELOG.md`
(round history), `docs/versioning.md`, `docs/production-readiness.md`
(checklist/env), `docs/beta-readiness.md` (ranked blockers),
`docs/leftovers-audit.md` (historical audit).
