# Flag-On Readiness — lock / auth / team / account authority

> **Activate slice A (Shady 2026-12-17): account authority + team
> workspaces are DEFAULT-ON core** — no clients/data exist, so the
> core completed and activated instead of shipping dark. Unset
> `ORGANIZER_ACCOUNT_AUTHORITY` / `TEAM_WORKSPACES` = on; only an
> explicit `off`/`0`/`false` rolls back (retired secrets stay
> retired). They leave this flip chain: the readiness report now
> names an explicit rollback as the abnormal state, and Better
> Auth providers are NOT a prerequisite (legacy email/password
> sessions are account authority). `ACCESS_LOCK_MODE` enforcing
> stages and `AUTH_BETTER_ENABLED` do NOT flip with this — shadow
> still only logs would-blocks, guest/door never see lock copy.
> The historical gate text below stays for those remaining flags.

Status re-verified 2026-12-14 at base `cf0ad62` (CI #220), (flags remain OFF by default at base `36d19ca`, CI #319 green, head given in brief; flip order unchanged)
design3 slice 3: scratch backfill dry-run → execute → idempotent
re-run and the honest `--check-flip=enforce-publish` refusal
re-proven; flag-on scratch guest/door screenshots (EN+AR, zero
price/lock copy) re-taken; `npm run flag-on:readiness` added as
the one read-only verdict over the lock/auth/team flags
(`ORGANIZER_ACCOUNT_AUTHORITY` joined the order in round 2;
its verdict is manual until the script covers it — named below). The ordered
final gate list is `docs/flag-on-final-checklist.md`.

The four flags in the table below ship **OFF** and stay off until
each gate passes in order. Activation round 2026-12-17 (no clients
or client data; core functions must not sit flag-locked, no unsafe
flip): flags whose operating requirements are complete in code are
now ON by default in code — `LINK_LIFETIME_MODE=enforce` (unset;
grandfathered/demo/bad-date fail-open), `AI_ORG_QUERY_PHRASING`
(unset/on, key-gated, validated with template fallback),
`AGENT_TOOLS` deterministic core (unset/on; ack re-scoped to the
model path, default budget cap $1) — and `PHOTO_OBJECT_STORAGE`
engages when complete R2 config appears (explicit `off` holds it).
Staying OFF, each for a named reason, not inertia:
`ACCESS_LOCK_MODE` (hybrid founding amounts approved 2026-12-22 then reopened same day — live test amounts only, pricing DEFERRED 2026-12-23 until the platform is finished; lock not flipped; even shadow exposes the
activation funnel + price preview; enforce needs grandfather
backfill + operator passkey), `AUTH_BETTER_ENABLED` (provider
credentials + custom domain are external; default-on would render
sign-in buttons that fail), `AGENT_MODEL` (no wired model call; budget cap not spend-enforced;
ack + key still required), MCP (no transport/OAuth; code constant).
Explicit `off` is the rollback for every default-on flag. Remaining
flips are Vercel env changes by the coordinator, one stage at a
time, each preceded by its readiness check and live verification.
Guest and door surfaces never show price, lock, or registration in
any mode — that is a constant, screenshot-proven in scratch for
this slice (EN+AR) and re-proven at every flip.

| Flag | Off (today) | On | Rollback |
|---|---|---|---|
| `ACCESS_LOCK_MODE` | unset/`off` = today's product, no gate DB reads | `shadow` → `enforce-publish` → `enforce`, one stage at a time | set `off` (any stage, instant) |
| `AUTH_BETTER_ENABLED` | existing email+password/secret/helper/PIN only | Google/Microsoft + Better Auth sessions | set `off` |
| `TEAM_WORKSPACES` | **default-on**: workspace roles wired, deny-by-default | (activated) | explicit `off`/`0`/`false` = team routes + `/team` 404, tables dormant |
| `ORGANIZER_ACCOUNT_AUTHORITY` | **default-on**: account + team roles are the ONLY organizer authority; anonymous creation refused; no new host secret/recovery/helper secret; legacy secret retires when saved into an account | (activated) | explicit `off`/`0`/`false` = legacy secret product (retired secrets stay retired — rollback never resurrects a credential) |

Three agentic flags sit outside this flip order:
`AGENT_TOOLS` deterministic core is ON by default since the
activation round (proposer/approval/analytics routes 404 only on
explicit off; `docs/agentic-tools.md`), `AGENT_AUTOMATION` is ON
by default since S5 (worker + action port + organizer surface
complete; emit is rule-gated so non-users record nothing;
`docs/agent-automation-events.md`) and `AGENT_MODEL` (off; no wired
model call exists — the deterministic planner is the only planner,
and `on` alone executes nothing). MCP is not a flag at all: exposure is a code constant
(`MCP_OAUTH_EXPOSURE_ENABLED = false`), `tools/call` refused, no
env flip exists. None flips on this page's chain; each has its own
operating requirements. Since the market flags round the readiness
report verdicts all of them anyway — half-on contradictions are
named blockers (`AGENT_TOOLS_ON_ACTIVATION_INCOMPLETE`,
`AGENT_AUTOMATION_ON_WITHOUT_AGENT_TOOLS`,
`AGENT_MODEL_ON_WITHOUT_AGENT_TOOLS` / `_WITHOUT_PROVIDER_KEY`),
because a flag nobody verdicts is how half-on states ship. The
canonical list of every staged flag, its engaging values, gate
class and rollback is `src/lib/shared/flag-registry.ts`; a value
set to something that engages nothing (e.g.
`PHOTO_OBJECT_STORAGE=on`, where only `1` engages) is reported as
`SET_BUT_IGNORED`, never silently read as off.

Three further staged flags are verdicted by the same report
(hardening round 2 slice B), defaults since the activation round:
`LINK_LIFETIME_MODE` (unset = `enforce`; `shadow`/`off` explicit),
`PHOTO_OBJECT_STORAGE` (complete R2 config engages; explicit `off`
holds staged creds inert) and `AI_ORG_QUERY_PHRASING` (unset/`on`
+ provider key present; explicit `off` = template).

Only exact strings engage (`on`, `shadow`, `enforce-publish`,
`enforce`); a typo/wrong-case value reads off and is named
`SET_BUT_IGNORED` — a mis-set env fails toward the live night,
never toward blocking it. Unset means the flag's code default
above, not automatically off. Sign-in method
never proves entitlement; team membership never proves paid; a
management link never proves paid.

## (a) Grandfather backfill — plan, dry-run, idempotence, rollback

Existing events are grandfathered: every event created at/before
the cutoff gets a pass (demo → `source='demo'`, others
`source='grandfathered'`, cap = max(billable, 1000), no expiry) and
`published_at = created_at`, so flipping the lock can never read a
healthy existing night as a draft. Foreign events are grandfathered
identically and otherwise untouched; the backfill reads counts/ids
only, never guest rows beyond the billable sum.

Machinery (already in tree, slice 5; rollback added this slice):
`scripts/access-backfill.ts` (dry-run by default),
`src/features/access/backfill.ts`, `reconcile.ts`,
`backfill-rollback.ts`, `scripts/access-backfill-rollback.ts`.

Runbook (scratch first, always; live only on coordinator word):

1. Scratch rehearsal: copy of schema + representative events →
   `npm run access:backfill` (dry-run plan + reconciliation counts,
   writes nothing) → execute with
   `--execute --confirm-grandfather-all --cutoff=<ISO>` → re-run:
   inserts 0 (idempotent via `attached_event_id` UNIQUE +
   `(source, source_ref)`), reconciliation `preCutoffUncovered: 0`.
   Proven in `tests/access-backfill.test.ts` +
   `tests/flag-on-readiness.test.ts` on scratch DBs. A dry-run
   also reports `wouldRefuse` — the exact refusal execution
   would hit (enforcing stage on, or a cutoff later than the
   first recorded backfill without the override) — so a green
   dry-run means execution can actually proceed; the CLI prints
   `EXECUTION WOULD REFUSE <code>` in that case.
2. Live dry-run: same command against live env, read the plan
   counts with Shady/coordinator eyes. Nothing written.
3. Live execute once, record the printed cutoff. A later-cutoff
   re-run is refused by name (`CUTOFF_AFTER_FIRST_BACKFILL`) so new
   drafts can never be grandfathered by moving the line; the
   override is explicit and audited.
4. Execution refuses while any enforcing stage is on
   (`LOCK_ALREADY_ENFORCING`): backfill happens at off/shadow.

Rollback, in order of preference:

1. **Flag rollback (primary, instant):** `ACCESS_LOCK_MODE=off`.
   Grandfather rows sit harmless; today's product returns. This is
   the answer to any live problem, at any stage, no questions.
2. **Data rollback (pre-enforce only):**
   `npx tsx scripts/access-backfill-rollback.ts` dry-run, then
   `--execute --confirm-remove-grandfather-passes`. Removes only
   backfill-created passes (grandfathered/demo with
   `grandfather:<eventId>` source_ref — paid/manual passes are
   structurally unreachable), un-stamps `published_at` only where
   it still equals the backfill stamp (`created_at`), one
   transaction, idempotent, summary audit row. Refuses while
   enforcing — flag rollback first, so no live night is ever
   un-entitled under enforce. Note: an event the host "published"
   after backfill but before enforce carries the backfill stamp;
   data rollback returns it to draft — correct, since no pass was
   ever paid for it. Original grandfather audit rows remain
   (append-only trail); a re-backfill re-inserts cleanly.

## Flip sequence (lock)

1. Backfill executed + recorded; reconciliation clean
   (`preCutoffUncovered: 0`, backfill audit row present).
2. `shadow`: evaluate + log would-blocks, block nothing. Read logs;
   healthy nights must not would-block.
3. Operator passkey gate green (`docs/operator-passkey-design.md`:
   ≥2 keys DB-counted + real ceremony) — required before any
   enforcing stage, because password step-up is refused there.
   Zero operator accounts is a flip **blocker**
   (`NO_OPERATOR_ACCOUNT`), not a warning: an attestation with
   nobody able to grant/revoke passes is a contradiction.
4. `enforce-publish`: publish boundary enforces (guest/door/export
   refuse on drafts, cap/cancelled/consumed live); create still
   shadow-logs. `--check-flip=enforce-publish` must print READY.
5. `enforce`: + account-to-create + one-draft limit.
   `--check-flip=enforce` READY first. Stage-skipping is refused by
   `evaluateFlipReadiness` (`STAGE_SKIPPED`).
6. At every stage: live-verify guest invite + door check-in on the
   demo and one real published night show no price/lock/registration
   copy, EN+AR. Any doubt → flag off, investigate in shadow.

## Auth flip (independent of the lock)

Provider setup by Shady (`docs/provider-setup-checklist.md`) →
redeploy → scratch verify → `AUTH_BETTER_ENABLED=on` → verify
Google/Microsoft sign-in, email-match password challenge (no
auto-link by unverified email, ever), existing password/secret/
helper/PIN flows unchanged → rollback = flag off. Magic link +
passkeys wait for the custom domain.

## Team flip (independent)

`TEAM_WORKSPACES=on` → verify `/team` roles (owner/admin/member/
viewer matrix, `docs/team-workspaces-design.md`), cross-account
IDOR denials, invite single-use, demo/personal-event isolation,
guest/door unchanged → rollback = flag off (tables dormant, no
data loss). OpenAPI documentation of `/api/team/*` lands with the
flip, not before.

## Account-authority flip (after auth, after team if team is used)

Order matters: accounts become the only organizer authority, so
this flip goes **after** `AUTH_BETTER_ENABLED` (the sessions people
will actually sign in with) and after `TEAM_WORKSPACES` when team
roles are in use — never before either. It is independent of the
lock stages, but flip it before support/runbooks start assuming
account-only management.

1. Inventory first: count legacy unowned events (operator overview
   owned vs legacy-unowned). Unowned events keep their secret
   until saved into an account — nobody is locked out — but the count is the
   migration tail and must be known before flipping.
2. Scratch rehearsal: signed-in creation is born owned with NO
   secret/recovery/helper issued; saving into an account retires secret +
   recovery + helper in one transaction and the old link then
   refuses; guest invite links and door credential work unchanged;
   demo explore unchanged; helper/management-secret/recovery routes
   refuse new issuance.
3. `ORGANIZER_ACCOUNT_AUTHORITY=on` → live-verify the same five
   behaviours on the demo + one real owned night, EN+AR, zero
   price/lock copy. Rollback = `off`: account ownership keeps
   working, events born secretless stay secretless, retired
   secrets stay retired.
4. `npm run flag-on:readiness` verdicts this flag since
   hardening round 2 slice B (2026-12-16): blocker
   `AUTH_BETTER_NOT_ON`, warnings for team-off-unconfirmed and
   the DB-counted legacy-unowned tail (`legacyUnowned=N`,
   demo excluded; unknown count named, never read as zero).
   The same report now also verdicts `LINK_LIFETIME_MODE`
   (shadow→enforce needs `--link-lifetime-shadow-reviewed`),
   `PHOTO_OBJECT_STORAGE` (half-configured named; flip stays a
   manual pre-flip review) and `AI_ORG_QUERY_PHRASING`
   (provider-key presence) — and, since the market flags round,
   `AGENT_TOOLS` / `AGENT_AUTOMATION` / `AGENT_MODEL` / MCP plus
   set-but-ignored values: every staged flag in the registry,
   codes/counts only. The manual checklist above still gates
   each flip.

## Flag-off zero-change proof

Defaults/typos = off for all four flags
(`tests/flag-on-readiness.test.ts`); team 404s + no home entry
(`tests/team-wiring.test.ts`); Better Auth routes refuse while off
(`tests/auth-better.test.ts`); lock gates do no DB read while off
(`tests/access-shadow.test.ts`, `access-backfill.test.ts`).
Scratch flag-on screenshots (this slice, EN+AR): lock publish gate,
auth sign-in, team roles, guest + door with no price/lock copy.

Manual activation once stages flip: `docs/activation-runbook.md`
(money arrives → operator issues bound one-time code → host
redeems → publish; nothing automatic, guest/door never see it).

## NOT done / blockers before any flip

Custom domain (passkey RP ID + Resend + magic link), passkey
enrolment/verification ceremony, provider console setup (Shady),
live backfill execution, final amounts from founding-amount evidence
(hybrid shape decided 2026-12-21), OpenAPI for team
routes at flip time, account-authority flip (order above; readiness-script
coverage landed 2026-12-16, hardening round 2 slice B). No flag flips on live in this slice.
