# Account data export + erasure — decision (market gap 9.10)

Status: export + erasure preview/request shipped ungated (no flag
gates them; they are privacy rights, not entitlement). Erasure
**execution** ships as an operator queue (market-gaps2 slice B,
migration 039) — never automatic, never owner-triggered alone:
request (owner) -> review (operator, typed reason) -> execute
(operator, fresh step-up, typed reason + ERASE confirm). This
file is the decision record for both halves.

## What shipped

- `POST /api/account/data-export` — the signed-in owner's own data
  as one JSON file: account, organizer profile, owned events with
  guests/tables/seats/bookings/check-ins/rules, owned halls and
  templates, pass/activation history, sign-in identities and
  sessions (names/dates only), workspace memberships, event audit
  rows. Owner session + CSRF + fresh password confirmation.
  No account-id parameter exists, so there is no IDOR surface.
  Credentials never export: columns are allowlisted per table and
  JSON blobs pass a recursive scrub (`features/account-data/`).
  Audit-logged (`account_data_exported`, counts only, migration
  038 `audit_log.account_id`).
- `GET /api/account/erasure` — dry-run preview: counts, blockers
  (upcoming event, active pass, workspace ownership, operator
  account), what execution deletes vs retains anonymised, and any
  pending request. Counts only; no guest is named.
- `POST /api/account/erasure` — records a pending request
  (password + explicit confirm). **Deletes nothing.**
- `DELETE /api/account/erasure` — withdraws the pending request.
- UI: "Your data" panel on `/home/profile`, EN + AR.
- Both routes are excluded from the public OpenAPI document
  (account-internal privacy surfaces, the account/passes
  precedent) and declared `account` in the access route inventory
  — explicitly not the `export` class, because a privacy export
  must never be gated on publish/entitlement/lock mode.

## Execution (operator queue, slice B)

- `GET /api/operator/erasure` — pending + approved queue, oldest
  first, each with a FRESH dry-run preview (counts + blockers).
  Operator only; the view is audit-logged. The requester's email
  is shown (identifying the request is the queue's purpose); no
  guest is ever named.
- `POST /api/operator/erasure/[id]` `approve|reject` — typed
  reason, CAS claim from `pending` only. Approval is refused
  while any blocker lives (upcoming event, active pass,
  workspace with other members, operator account).
- `POST .../erasure/[id]` `execute` — only from `approved`,
  blockers re-checked, typed `ERASE` confirm, one transaction,
  explicit cascade scoped to the account's OWNED data: owned
  events (anonymised tombstone, invite-token tombstones dropped,
  check-ins/seats/guests, identity/labels/film/catering/print,
  activation rows, AI rows for those events, audit detail
  scrubbed), unreferenced custom venues, halls/setups/versions
  (+ orphan photos), templates, organizer profile, workspace
  memberships/invites/memberless owned workspaces, sessions,
  identities, passkeys, verifications. Privacy slice B completed
  the cascade (full audit + windows in
  `docs/retention-policy.md`): removed-guest snapshots, agent
  tasks/approvals, automation rules/outbox/runs deleted;
  agent/automation audit, support grants, access audit and
  workspace audit retained anonymised/scrubbed; invites bound to
  the erased email deleted; orphaned `r2:` venue-photo objects
  DELETEd post-commit with failures counted, never hidden. The account row becomes
  an anonymised tombstone (`erased_at`, scrubbed email/password/
  name) so retained `event_passes` + `access_audit_log` keep a
  PII-free FK target. Demo (explicit guard + never owned),
  foreign and unowned legacy events are untouched. A second
  execute returns the stored counts and deletes nothing
  (idempotent). Both audit trails record review + execution
  with counts only; nothing is sent automatically.
- Support break-glass D8 rides the same migration:
  `support_access_grants` — one owned event, read-only counts,
  reason + step-up to grant, 60-minute ceiling, expiry/revoke
  enforced at use, grant/use/revoke in both audit trails
  (host-visible generic detail). Demo/unowned refused.

## Why execution is not automated (owner-alone)

1. **Live nights.** Erasing a host whose event is upcoming breaks
   guests and the door team who rely on the links. Guest
   protection is a constant; execution must wait for, cancel, or
   hand over those nights — a human-shaped decision per case.
2. **Entitlement/money records.** `event_passes`,
   `activation_codes`, `access_audit_log` are the accounting and
   refund-dispute trail. They must be retained, then unlinked —
   which needs a retention window decision (below), not a delete.
3. **Audit trail.** `audit_log` rows are never deleted by the app.
   Some details carry guest names (bulk-edit undo). Anonymisation
   must scrub details for the account's events and NULL
   `account_id` — designed below, not yet proven against every
   detail shape.
4. **Workspace ownership.** A workspace creator leaving orphans
   members. Ownership transfer does not exist yet.
5. **Legacy management-link events.** Events not owned by the account
   are untouched by account erasure; their management links keep
   working. The preview counts owned events only — execution
   copy must say this plainly so nobody believes a management-link
   night was erased when it was not.
6. **Backups.** Live-DB erasure does not reach backups; they age
   out on rotation. The retention policy names a 35-day target
   ceiling, but rotation is operator-run and unenforced today,
   so promising erasure from backups inside that window would
   still be a lie (docs/retention-policy.md).
7. **OAuth-only accounts** have no password to confirm with
   (sentinel hash). Export/erasure-request refuse by name
   (`PASSWORD_CONFIRM_UNAVAILABLE`) until a provider re-auth or
   passkey confirmation exists. Preview still works.

## Execution design (when built — operator process first)

One transaction, in this order, after blockers clear:

1. Revoke sessions (`host_sessions`, `auth_sessions`), delete
   identities/passkeys/verifications (`account_identities`,
   `auth_passkeys`, `auth_verifications`).
2. Delete owned events through the existing `deleteEvent` path
   (tombstones first, FK-safe order — never a raw cascade), then
   halls/setups/versions, templates, organizer profile, client
   labels, wedding film, catering freezes, print runs.
3. Workspace memberships removed; owned workspaces transferred
   or deleted only when memberless.
4. Anonymise retained records: `audit_log.account_id = NULL` and
   detail scrub for the account's event ids; `event_passes` /
   `activation_*` / `access_audit_log` keep amounts/dates with
   `account_id`/`target_account_id` replaced by a tombstone id
   after the retention window; `erasure_requests` row resolved
   with the account link removed last.
5. Delete `host_accounts` row last (FKs point at it).
6. Mark the request resolved; the resolution itself is audited
   in the operator trail with counts only.

Decisions still needed (Shady/operator):

- Retention windows are decided as policy defaults in
  `docs/retention-policy.md` (accounting/audit 730 days, backups
  35-day target); the accounting window needs Shady/accountant
  confirmation before client-facing use, and backup rotation
  needs enforcement by the storage/backup slice.
- Whether upcoming-event erasure waits, cancels with guest
  notice (manual sending only — never automatic), or transfers.
- Workspace ownership transfer shape.
- OAuth/passkey confirmation for step-up (with Better Auth flip).
- Operator queue surface for pending requests
  (`listPendingErasureRequests` exists; no UI yet).

## Stranger-alone proof (gap 7.2)

`tests/stranger-alone-journey.test.ts` runs the whole journey on
a scratch DB through the real routes under the shipped config
truth (`src/lib/shared/flag-registry.ts`): core account authority,
team workspaces and link lifetime are default-ON (unset engages;
link lifetime unset = enforce, grandfathered), the access lock
(`ACCESS_LOCK_MODE`) is OFF, and the staged default-off flags stay
off for their named reasons (`AUTH_BETTER_ENABLED` external
provider/domain, `PHOTO_OBJECT_STORAGE` external R2 config,
`AGENT_MODEL` model spend; MCP has no flag and no exposure):
register →
create confirmation-only wedding saved to the account → edit →
publish entry (refused by name, `ENTITLEMENT_REQUIRED` — a pass
is bought/issued, never self-minted) → guest RSVP on the one
general link → host sees the reply. It proves zero operator
intervention (no pass, code, request or operator row exists) and
that a second stranger sees/edits none of it. Remaining gap,
named: under a future lock flip the stranger's last step is
payment/manual activation by design; with the lock OFF (core
default-ON, staged flags as named above — not "flags OFF") the
guest journey already works, which is today's product.
