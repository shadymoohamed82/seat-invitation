# Business model — flexible by design, priced by decision

Status: hybrid shape approved by Shady 2026-12-21, exact founding amounts approved 2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then: couples once per occasion (Entry EGP 699, Complete EGP 1,999 headline), done-for-you EGP 4,999 in total, organizers EGP 2,999 per event, venues EGP 2,499 a month only after a free pilot; free build/preview, amount confirmed before manual InstaPay/Vodafone Cash payment, gateway later. Founding test amounts are not final-forever prices and no amount gates a feature in code; the access lock stays off and no payment is taken yet.
No discount or "free forever" promise is stated or implied; customer
copy reads the amounts from `src/lib/shared/pricing.ts` (/pricing,
the funnel, llms.txt); the two dictionary copies are pinned to
that leaf by test so they cannot silently desync. Research behind the shapes:
`docs/saas-research.md`. Plain-Arabic decision map for the owner:
`docs/decisions-plain.md`. Market-face honesty today:
`docs/market-readiness.md` ("building and previewing are free; the
exact amount is confirmed before any payment").

Constants that every shape must obey, no exceptions: flags OFF until
their own gate (the access lock does not flip for a pricing idea), no
automatic sending ever, tenant isolation, EN/AR language purity, guest
and door never see price, lock or registration, no paid services
without a decided need, no invented clients/testimonials/counts.
Persona-true defaults: a wedding is one link, invitation + RSVP, with
hall/seating/meals/QR as independent opt-ins; simple users are never
forced through professional features — including billing features.

## The one concept everything hangs on: entitlement

The platform already separates four layers (`docs/account-model.md`):
user account, organizer identity, occasion identity, and ownership /
permissions. Money attaches to none of those directly. It attaches to
an **entitlement**: a grant with identity — its own row, state, guest
cap, source and audit trail — attached to an event
(`event_passes.attached_event_id`, migration
`migrations/023-access-control.sql`). Whoever legitimately runs that
night (owner, team, door, guests) inherits the event's state; nobody
re-pays because a team member opened the dashboard.

Why this shape, from the research: Paperless Post meters per
recipient and surprises hosts at send time; Cvent meters per
registrant on top of a licence and compounds against success; Luma's
one honest trade (fee per ticket vs monthly) works because it is a
single choice. Our equivalent single choice is: **an occasion is
opened under an entitlement, and the only question a shape answers is
how entitlements are granted.** Publish checks, guest caps, audit and
refunds then behave identically under every shape — no rebuild when
the owner decides.

Entitlement states already designed: available, active, consumed,
expired, refunded, revoked. Grants are idempotent by source +
source reference (manual code redemption first, provider webhook
later); the recorded amount/currency is a server-written snapshot,
never trusted from a client. The internal organizer guest-cap tiers in
`src/lib/shared/pricing.ts` (legacy USD bands) are explicitly not a customer promise; the public EGP founding amounts beside them are
the only announced amounts, labelled founding-test wherever shown.

## The shapes (hybrid chosen 2026-12-21; entitlement supports each)

### A. One-off occasion (individual / couple)

One entitlement opens one occasion: the wedding, birthday, family
night. The organizer prepares everything free, sees the full price
before any payment, pays once if/when they choose to open it, and
never meets a renewal. Fits the persona truth that a couple hosts
once and must not be sold a subscription. Research analogue:
Paperless Post coins-per-event, minus the coin arithmetic and the
per-element upsells.

### B. Per-event (professional, occasional)

Same entitlement, bought per event by an organizer who runs a few
nights a year (company dinner, conference). Team members on their own
accounts work under the event's entitlement; headcount of staff is
never the meter (Planning Pod lesson: unlimited users, permissions
are the control). Fits irregular volume without a standing charge.

### C. Subscription (recurring organizer / community)

A subscription periodically grants entitlements — the schema already
names this path (`kind='subscription_event'` passes minted per period,
or publish checks answered from a subscriptions table with
`kind='subscription'`; `subscription_ref` is deliberately FK-free
until the table exists). The organizer's home (identity, saved
venues, templates, past occasions) is the retention asset, Luma's
calendar lesson translated to private occasions. Cancellation must
never strand a published occasion: entitlements already attached to
events stand; only future grants stop.

### D. Venue / concurrent-events (hall owner)

Metered by how many client events run at once, not by guests or staff
(Planning Pod's volume logic). The venue's saved halls and setups are
reused per client night; each client occasion still carries its own
entitlement and its own privacy boundary — a venue shape must never
let one client see another client's guests (tenant isolation is a
gate, not a feature). Fits a hall running many nights where per-event
checkout friction would be absurd.

Shapes compose: a venue on D can still open a one-off A occasion; a
subscriber on C can buy a B event beyond their period grants. The
entitlement ledger is the single truth; shapes are only grant
producers.

## What is never metered, in any shape

- Guests replying, declining, picking a seat, or showing a code.
- The door team checking guests in, online or offline.
- Team members existing (permissions, not seats).
- Looking at the labelled sample/demo.
- Exporting or erasing your own data.
- Sending: the organizer sends invitations themselves, manually;
  there is no per-message meter because there is no automatic sending.

## Decision criteria (how founding amounts become final prices)

The founding amounts are NOT settled: reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then. Corrected/final amounts are set from
that decision and evidence gathered at the live test amounts. That proposal must answer:

1. **Who actually arrived?** Segment mix from real sign-ups (couples
   vs companies vs venues), not forecasts.
2. **Repeat rate:** how many organizers created a second occasion —
   the fact that separates shape A/B from C/D.
3. **Cost per event:** measured operating cost (hosting, storage, AI
   where used) per opened occasion, so any amount covers cost with
   margin and stays honest on free tiers until then.
4. **Willingness shape:** where hosts hesitated (publish moment vs
   renewal moment), observed, not surveyed into existence.
5. **Egypt + global fit:** payment methods actually available to our
   first customers, currency handling recorded as paid (never a
   silent conversion rate), and support load per shape.

The chosen primary shape per segment is A for couples, B for
organizers, C/D for venues/planners after a free pilot. Final
amounts and grandfathering return to Shady with conversion evidence.
Until the lock's own gates verify: no lock blocks anyone, and the
founding amounts on /pricing are the only amounts shown.

## Launch sequence from the approved shape

1. Founding amounts shown on /pricing from the single pricing leaf;
   final amounts update that leaf only, from conversion evidence.
2. Refund terms approved 2026-12-22 and written EN + AR on
   /pricing and /help (full before publish; full within 14 days
   of paying while unsent; after sending, free postponement on
   the same link/entitlement or 12-month credit on cancellation;
   full on material platform failure). A standalone terms page
   is still to be written from real behaviour.
3. Manual InstaPay/Vodafone Cash activation first; a gateway
   producer later behind the existing grant idempotency (webhook =
   source reference), manual codes remain the fallback.
4. Flag-on gates in order (`docs/flag-on-readiness.md`): backfill,
   operator passkey, provider setup — each verified before any flip.
5. Market copy updated in the same release: price shown before
   payment, guest/door surfaces untouched and re-verified price-free.

## Explicitly not decided / not built

- No final-forever amounts beyond the labelled EGP founding test
  amounts, no discounts,
  no trials with invented terms. Refund terms are the approved
  2026-12-22 terms above; no checkout/gateway is promised.
- No ticket selling or percentage-of-ticket revenue (guests never see
  price; we are not a ticketing marketplace).
- No per-message, per-guest-reply or per-staff-seat metering.
- No subscription table or payment provider built; the pricing page
  states the shape, the founding amounts (live test amounts,
  model reopened — see Status) and refund terms.
