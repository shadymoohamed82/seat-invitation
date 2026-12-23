# Account model & platform admin — Event Management & Operations Platform

Market-readiness slice A audit, 2026-12-14. This platform is an
event management & operations platform for individuals and
professionals — not an invitation or seat-booking tool; those
are capabilities an occasion may switch on. This document names
the identity layers so no future slice collapses them, and
records what the platform admin (operator) can and cannot see.

## The four layers (never collapse them)

| Layer | Row | Key | What it is | What it is NOT |
|---|---|---|---|---|
| User account | `host_accounts` (+ `host_sessions`, `account_identities`, `auth_passkeys`) | account id | The login identity: email, password hash, verified-email state, `is_operator` flag (DB-set only). One person/company login. | Not a brand, not an occasion, grants no event by itself. |
| Organizer identity | `organizer_profiles` | account id | The stable public identity across all their events: display/organization name EN+AR, logo, colours, contact, defaults (hall/meals/door/language). A professional's shopfront; an individual may leave it empty. | Not ownership — a profile over someone else's event changes nothing. |
| Occasion identity | `events` + `event_identity_overrides` (+ client labels) | event id | This one night: its name/date/type label, per-event identity override (couple names, show/hide host line), capability data (hall/meals/door/link mode by data, never by type). | Not the organizer; renaming an occasion never touches the profile. |
| Ownership & permissions | `events.owner_account_id`, `workspaces`/`workspace_members`/`workspace_invites`, door credential, guest token | event id | Who may act: owner account (full), team members on their OWN accounts with per-member workspace roles (owner/admin/member/viewer, deny-by-default matrix), door team (event-scoped credential), guest (own invitation token). | Identity rows grant nothing; only these rows authorize. |

Precedence when rendering identity: event override > organizer
profile > venue theme > built-in. Precedence when authorizing
(`authorizeEvent`): demo explore (named exception) > owner
account > team role (`TEAM_WORKSPACES` default-on) — with the legacy
management/helper secret accepted ONLY for a legacy UNOWNED event
until it is saved into an account (then it retires), or under the
explicit `ORGANIZER_ACCOUNT_AUTHORITY=off` rollback
(account-based organizer, Shady 2026-12-14, activated 2026-12-17: no
secret management link as a permission mechanism; guest links and
door credentials are separate and stay).

Entitlement attaches to the EVENT, not the person
(`event_passes.attached_event_id`): whoever legitimately runs
that night — owner, team, door, guests — inherits its state.
A future subscription mints/answers through the same
entitlement shape (`kind='subscription_event' | 'subscription'`
already named); the pricing shape is the approved hybrid
(2026-12-21, founding amounts 2026-12-22 reopened same day, pricing DEFERRED 2026-12-23 until platform finished, live test amounts only, lock OFF: per-occasion/
per-event first, venue monthly only after a free pilot) and
this model serves each producer.

## Platform admin (operator) — what exists

Shady alone: a signed-in account with `is_operator=1` set by
direct DB action only, fresh step-up (passkey required once
the lock enforces) for mutations, typed reason + audit row in
the same transaction for every change, every view audit-logged.

- **Entitlements**: grant/revoke/refund/extend/cap/move passes,
  ledger (who paid), activation-code issue + awaiting queue,
  account/event search (counts only), host's own pass history.
- **Overview** (slice A): `GET /api/operator/overview` + the
  operator page section — aggregate counts only: accounts
  (total/verified/operators/new/with-events/with-profile),
  events (owned vs legacy-unowned, published/draft/cancelled,
  upcoming/past, in-workspace, by type), guests (invited/
  confirmed/declined/checked-in/awaiting approval), passes by
  status/source + recorded revenue per currency (refunded/
  revoked excluded), activation awaiting, AI usage 7/30d by
  stage, check-ins 30d, stored-photo/film bytes (hall photos,
  venue photos, logos, wedding films), halls/templates, team
  workspaces/members/pending invites, active sessions,
  passkeys, audit volume. Demo event + sample guests excluded
  from every real count.
- **Security/recovery**: operator audit log, legacy no-proof
  event recovery (break-glass, audited), passkey readiness,
  backfill/reconcile/flag-on readiness machinery.
- **Access lock**: staged flag `ACCESS_LOCK_MODE`
  off → shadow → enforce-publish → enforce (OFF today; flip
  gated on grandfather backfill + operator passkey).

## Privacy contract

The operator reads accounts, passes, event names/dates (search/
ledger) and counts — never guest rows. The overview selects
only `COUNT/SUM/GROUP BY` over status-like columns: no name,
email, phone, token, entry code, note or photo content is
selectable, proved by test (seeded secrets absent from the
result). Guest/door surfaces never see price, lock or
registration. Nothing is ever sent automatically.

## Launch-essential vs deferrable (audit verdict)

Launch-blocking, built in slice A: the aggregate overview
(above) — without it the operator cannot see accounts, usage,
storage growth against free-tier limits, or security posture
at market launch — plus this model doc and its invariant tests.

Already present, not rebuilt: operator mutations/ledger/audit/
search/activation/recovery, staged access lock + backfill +
reconcile, team workspaces + per-member roles (default-on),
organizer profiles + occasion overrides, bound-invite proof,
passkey step-up machinery.

Deferrable, named with owners in the slice report: support
break-glass into a client's data (D8 decision), subscription
producer + payment provider, operator multi-admin roles,
account suspension/deletion + data export/erasure tooling,
per-account storage quotas, charts/time-series, flipping
`ACCESS_LOCK_MODE` enforcing stages / `AUTH_BETTER_ENABLED`
(each its own gate; account authority + team are already
default-on, explicit off is rollback only).
