# Operator Passkey Design — ≥2 keys before the lock goes live

Status: design + readiness counting built; enrolment/verification
ceremony NOT built — it waits for the custom domain. Re-verified
2026-12-14 at base `cf0ad62` (CI #220): scratch readiness honestly (flags remain OFF by default at base `36d19ca`, CI #319 green, head given in brief; flip order unchanged)
reads 0/2 with no operator account, and
`npm run flag-on:readiness` surfaces the count + ceremony
attestation beside every other flip gate. Flags stay OFF; nothing
here fakes a passkey. Final gate list:
`docs/flag-on-final-checklist.md`. Plain-language decision
(AR+EN, providers vs passkey vs magic link/Facebook):
`docs/auth-passkeys-providers.md`.

## Why, and the locked rule

The operator account (Shady alone, `is_operator` set by direct DB
action only) grants/revokes passes and reads the money ledger. Once
any enforcing lock stage is on, password step-up is refused by the
existing go-live gate (`operatorStepUpGate` in
`src/features/access/operator-auth.ts`) — flipping first would lock
the operator surface rather than run it password-only. Locked rule:
**operator passkey mandatory before lock enforce, with ≥2 passkeys
enrolled** so one lost/broken device never locks Shady out of his
own product.

## What exists today (verified in tree)

- `auth_passkeys` table (migration 034): public keys only —
  `credential_id` unique, `public_key`, `counter`, `transports`,
  `device_label`. Empty until enrolment lands.
- Step-up stamp on `host_sessions` (migration 025): 10-minute life,
  `step_up_method` password|passkey; a password stamp minted in
  shadow stops satisfying the moment the lock enforces.
- `performStepUp` refuses `method: "passkey"` by name — the shape is
  ready, verification is honestly absent, never faked.
- Readiness counting (this slice): `operatorPasskeyReadiness()` in
  `src/features/access/operator-passkey.ts` — DB-counted, one
  operator account must hold ≥2 keys, non-operator keys never count,
  counts only leave the function. `scripts/access-backfill.ts
  --check-flip=…` now requires enrolment-ready **and** the ceremony
  attestation; the `--passkey-verified` flag alone can no longer
  claim ready.

## The domain gate (why enrolment is not built yet)

A WebAuthn credential is bound to its Relying Party ID (the domain).
Enrolling on `seat-invitation.vercel.app` and later moving to a
custom domain orphans every enrolled key. Enrolment therefore lands
in the same round as the custom domain: RP ID = the custom domain,
`BETTER_AUTH_URL` and OAuth redirect URIs move together
(`docs/provider-setup-checklist.md` §1).

## Enrolment design (auth round, behind AUTH_BETTER_ENABLED)

1. Library: Better Auth passkey plugin (`@better-auth/passkey`,
   MIT, same family as the pinned better-auth 1.7.30) over the
   existing `auth_passkeys` shape — search-before-building was done
   for Better Auth itself; re-check plugin version/licence at build
   time. Never hand-roll WebAuthn verification.
2. Enrol only while signed in as the operator **and** freshly
   stepped up (password today). Each key gets a device label Shady
   types ("phone", "laptop") — readiness warns when two keys do not
   carry two distinct labels.
3. Enrol **two keys on two devices** (phone + laptop minimum; a
   hardware key as third is welcome). Verify each immediately with a
   real step-up ceremony before counting it.
4. Audit every enrol/remove/verify in `access_audit_log`
   (actor, action, device label, counter — never credential
   material beyond the public credential id already stored).

## Verification / step-up design

- `performStepUp({method:"passkey"})` verifies the assertion via
  the plugin against `auth_passkeys`, checks the signature counter
  advances (clone detection), stamps `step_up_method='passkey'`.
- Challenge: server-generated, single-use, short-lived, bound to the
  operator session; rate-limited like login (existing `auth` bucket).
- Failure is a flat named refusal; no oracle about which key failed.

## Recovery (all keys lost)

Recovery must never become a password backdoor around the gate:

1. First resort: the second device (that is what ≥2 is for).
2. If both are gone: flag rollback (`ACCESS_LOCK_MODE=off`, Vercel
   env — Shady/coordinator), which restores password step-up;
   re-enrol two keys; flip back up stage by stage. The lock being
   off is visible and audited by the flip record, unlike a silent
   recovery code.
3. No emailed/SMS recovery, no support override, no second operator
   account as a spare key. `is_operator` changes stay direct-DB
   actions by Shady.

## Flip gate (all must hold before enforce-publish)

- [ ] Custom domain live; RP ID = custom domain.
- [ ] ≥2 passkeys on Shady's operator account, distinct device
      labels, `operatorPasskeyReadiness().ready === true`.
- [ ] Real passkey step-up verified end-to-end (grant a scratch
      pass with passkey step-up; password step-up refused under
      enforce-publish in scratch).
- [ ] Backfill recorded + reconciliation clean
      (`docs/flag-on-readiness.md`).
- [ ] Only then `--passkey-verified` attestation is honest.

## NOT done

Enrolment UI/routes, assertion verification, plugin dependency,
custom domain. Each waits for the domain decision; the counting
gate above is live in code now so the flip can never be claimed
ready on attestation alone.
