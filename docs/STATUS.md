# Status — the one authoritative page (REC-0, 2026-12-28)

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

## Verified state (2026-12-28, REC-0)

| Thing | Truth |
| --- | --- |
| Remote `main` head | `1911fa57fe84` (pushed 2026-12-25) |
| Live | https://seat-invitation.vercel.app — `/api/health` `{"status":"ok","db":true,"commit":"1911fa57fe84"}` |
| Push CI at head | run 51802393817 literal **success**; CodeQL run 51802393702 success |
| Scheduled screens CI | run 52090184075 (2026-12-27) literal **failure** — seed step, see Open items |
| Product / API / MCP | `3.0.0-beta.1` / OpenAPI `2.0.0` / MCP `0.1.0-prep` unexposed (`docs/versioning.md`) |
| Migrations | `000`–`054`, next free `055` (`migrations/`) |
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

1. **Screens CI seed failure** — weekly job sets no
   `GUEST_TOKEN_PEPPER`; demo seeding fails closed since
   migration 052 (reproduced locally; seed passes with a scratch
   pepper). Fix + axe step staged in the working tree's
   `ci.yml`; **blocked on workflow-push permission** (browser
   upload or workflow-scoped credential). Axe stays manual-local
   (`npm run test:a11y`, 13/13 EN/AR 390 last run), not a CI gate.
2. **Shady eyes/phone PASS** on the live head; stranger-alone and
   real-phone door rehearsals (`docs/stranger-alone-protocol.md`).
3. **Guest-token HIGH** narrowed, not closed: operator
   backfill/soak/contract/backup rotation
   (`docs/adr-guest-credential-derivation.md`).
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
   `1911fa57fe84`; remaining unswept surfaces are a named class,
   swept per lane with fail-first tests, never assumed clean.

## Where detail lives

`README.md` (product + flags), `ARCHITECTURE.md`,
`SECURITY.md`, `DESIGN.md`, `DEPLOYMENT.md`, `CHANGELOG.md`
(round history), `docs/versioning.md`, `docs/production-readiness.md`
(checklist/env), `docs/leftovers-audit.md` (historical audit).
