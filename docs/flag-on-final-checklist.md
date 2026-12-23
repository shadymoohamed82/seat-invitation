# Flag-On Final Checklist — the whole gate list on one page

> **Activation round (Shady 2026-12-17): core is DEFAULT-ON** —
> no clients/data exist, so completed core activated instead of
> shipping dark. ON by default: `ORGANIZER_ACCOUNT_AUTHORITY`,
> `TEAM_WORKSPACES` (unset = on; only explicit `off`/`0`/`false`
> rolls back, retired secrets stay retired), `LINK_LIFETIME_MODE`
> (enforce), `AI_ORG_QUERY_PHRASING`, `AGENT_TOOLS` deterministic
> core; config-gated: `PHOTO_OBJECT_STORAGE` (complete R2 config
> engages, explicit `off` holds). Better Auth providers are NOT
> a prerequisite for account authority (legacy email/password
> sessions are account authority). Still OFF: `ACCESS_LOCK_MODE`
> enforcing stages (founding amounts approved then reopened 2026-12-22 — live test amounts only, pricing DEFERRED 2026-12-23 until the platform is finished; lock not flipped; shadow only logs
> would-blocks, guest/door never see lock copy),
> `AUTH_BETTER_ENABLED` (providers/domain),

Status verified 2026-12-14 at base `cf0ad62` (CI #220); the
activation round above supersedes the old all-OFF status for the
flags it names. Still OFF —
`AGENT_MODEL`
(no wired model call, ack + key required); MCP exposure is a
code constant, not a flag. This checklist remains the ordered
gate list for the flags still off. It is the ordered final gate list; the detail lives
in `docs/provider-setup-checklist.md` (Shady's console work),
`docs/flag-on-readiness.md` (backfill + flip sequence),
`docs/operator-passkey-design.md` (≥2 keys), and
`docs/activation-runbook.md` (money → code → publish).

One command prints the current verdict at any moment (read-only,
codes/counts only, never secret values):

```bash
npm run flag-on:readiness            # report, exit 0
npm run flag-on:readiness -- --check # exit 1 while no gate is ready
```

Today it honestly reads: lock `off -> shadow` READY (shadow blocks
nothing), auth NOT READY (no provider configured), operator
passkeys 0/2, team/agent flags = manual gates, MCP not exposed,
no set-but-ignored values. Enforcing stages and the auth
flip stay NOT READY until the gates below pass, in order.

## Shady's actions (only Shady can do these)

Secrets go **straight from the provider console into Vercel**
(Project → Settings → Environment Variables, Production) — never
chat, never a file, never a screenshot. After each item reply only
**"done" + the expiry date if the console shows one** (or "no
expiry shown"). Full click-by-click: `docs/provider-setup-checklist.md`.

- [ ] 1. `BETTER_AUTH_SECRET` (≥32 chars, password manager) +
      `BETTER_AUTH_URL=https://seat-invitation.vercel.app` in
      Vercel Production. Reply: "done, no expiry".
- [ ] 2. Google OAuth client (consent screen published, scopes
      `openid`/`email`/`profile`, redirect
      `https://seat-invitation.vercel.app/api/auth/better/callback/google`)
      → `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` in Vercel.
      Reply: "done" + expiry if shown.
- [ ] 3. Microsoft Entra app registration (any directory +
      personal accounts, redirect
      `https://seat-invitation.vercel.app/api/auth/better/callback/microsoft`,
      longest client-secret expiry) → `MICROSOFT_CLIENT_ID` /
      `MICROSOFT_CLIENT_SECRET` in Vercel.
      Reply: **"done, expires YYYY-MM-DD"** — this one really
      expires and sign-in breaks the day it does.
- [ ] 4. Resend account (free tier). Sending domain waits for the
      custom domain — a vercel.app subdomain cannot carry
      SPF/DKIM. When the domain exists: DNS records → Verified →
      Sending-access key straight into Vercel as `RESEND_API_KEY`.
      No code sends email yet; nothing automatic, ever.
      Reply: "done" + domain verified yes/no + expiry if shown.
- [ ] 5. Custom domain decision (purchase + DNS). This unlocks
      passkey enrolment (RP ID = domain), Resend verification,
      and magic link — all three move together, never piecemeal.
- [ ] 6. After the domain + enrolment round: enrol **≥2 operator
      passkeys on two devices** (phone + laptop), distinct labels,
      each verified with a real step-up. No enforcing lock stage
      before this — password step-up is refused there by design.

## Coordinator actions (in order, one flip at a time)

- [ ] 1. After Shady's "done" replies: redeploy (env needs a
      deploy), record expiry dates with a renewal reminder
      ≥2 weeks before the Microsoft expiry, run
      `npm run flag-on:readiness` against live env — provider
      blockers must be gone before any auth flip. Flag still OFF:
      `/api/auth/better/status` answers 404, buttons hidden.
- [ ] 2. Backfill rehearsal in scratch (dry-run → execute →
      idempotent re-run inserts 0 → `preCutoffUncovered: 0`),
      then live dry-run read with Shady, then live execute once
      and record the printed cutoff
      (`docs/flag-on-readiness.md` §a). Refused while enforcing;
      later-cutoff re-runs refused by name.
- [ ] 3. `ACCESS_LOCK_MODE=shadow`: read would-block logs; healthy
      existing nights must not would-block. Rollback = `off`.
- [ ] 4. Passkey gate green: ≥2 keys DB-counted
      (`operatorPasskeyReadiness().ready`) **and** a real ceremony
      verified — only then is `--passkey-verified` honest.
      Zero operator accounts is a blocker, not a warning.
- [ ] 5. `enforce-publish` only when
      `npm run access:backfill -- --check-flip=enforce-publish`
      prints READY; then `enforce` the same way. Stage-skipping
      is refused (`STAGE_SKIPPED`).
- [ ] 6. `AUTH_BETTER_ENABLED=on` as its own independent step:
      verify Google + Microsoft sign-in, the email-match password
      challenge (no auto-link by unverified email, ever), and
      legacy password/secret/helper/PIN flows unchanged.
- [ ] 7. `TEAM_WORKSPACES=on` as its own step (manual gate):
      role matrix, cross-account IDOR denials, invite single-use,
      demo/personal isolation; team OpenAPI lands with the flip.
- [ ] 8. `ORGANIZER_ACCOUNT_AUTHORITY=on` as its own step, AFTER
      auth (item 6) and team (item 7): legacy-unowned count known
      first, scratch rehearsal (born-owned secretless creation,
      saving into an account retires secret/recovery/helper, guest + door
      unchanged), then live-verify. Rollback = `off`; retired
      secrets stay retired. Detail:
      `docs/flag-on-readiness.md` account-authority section.
- [ ] 9. At **every** stage: live-verify guest invite + door on
      the demo and one real published night, EN+AR — zero price,
      lock, or registration copy. Any doubt → flag off,
      investigate in shadow. Guest/door never see price/lock in
      any mode; that is a constant, not a stage setting.

## Stop conditions (any one = do not flip, flag off if flipped)

A secret pasted into chat (rotate it, re-enter in Vercel, never
reuse) · a half-configured provider pair · shadow would-blocking
a healthy night · `preCutoffUncovered > 0` · fewer than 2 operator
passkeys or no verified ceremony · price/lock/registration copy
on a guest or door surface in either language · a live night at
risk for any reason — rollback is instant and blameless.

## NOT done (named, owned by the gated steps above)

Provider console setup (Shady, items 1–4) · custom domain
(Shady's decision, item 5) · passkey enrolment/verification
ceremony + plugin (domain round) · Resend code wiring + magic
link (domain) · live backfill execution · every flag flip ·
final amounts from founding-amount evidence (shape decided 2026-12-21 — entitlement
stays neutral) · Paymob/Paddle (manual activation v1,
`docs/activation-runbook.md`) · Facebook sign-in (later) · team
OpenAPI (at team flip) · account-authority flip (item 8; readiness-script coverage
landed 2026-12-16 — all seven staged flags verdicted). No flag flips on live here.
