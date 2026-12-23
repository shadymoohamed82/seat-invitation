# Activation Runbook — manual activation, end to end

Status: machinery built and scratch-proven, re-verified
2026-12-14 at base `cf0ad62` (CI #220) — tiers/bands re-checked (flags remain OFF by default at base `36d19ca`, CI #319 green, head given in brief; flip order unchanged)
against `src/lib/shared/pricing.ts` (internal organizer caps
120/300/600; public EGP founding amounts Entry 699 /
Complete 1,999 / done-for-you 4,999 total / organizer 2,999
per event / venue 2,499 a month after pilot, approved
2026-12-22 then reopened same day — live test amounts only,
pricing DEFERRED by Shady 2026-12-23 until the platform is finished; no price/lock change before then) and the 30-day code life against
`ACTIVATION_CODE_TTL_MS`; flags ship **OFF**
(`ACCESS_LOCK_MODE` unset = off). Final gate list:
`docs/flag-on-final-checklist.md`. This runbook is what the
operator (Shady alone) and the host do once the lock stages flip
per `docs/flag-on-readiness.md`. It flips nothing by itself.
Pricing shape is the hybrid with founding amounts (reopened 2026-12-22, pricing DEFERRED 2026-12-23 until the platform is finished, live test amounts only)
(couples per occasion, organizers per event, venues monthly
only after a free pilot); a pass still opens one event of a
cap size, and no amount gates a feature in code. Lock off,
no payment taken yet. Guest and door surfaces never show price, lock, or
registration in any stage. Nothing is ever sent automatically:
every message below is typed and sent by a human.

## The shape (locked 2026-12-12)

- Demo stays open. A real event needs a registered account and
  starts as one private draft (no working guest links, door, or
  print while draft).
- Payment buys a pass with a guest cap — internal caps 120 /
  300 / 600 billable guests; the customer-facing amount is the
  EGP founding test amount for their shape (model reopened;
  pricing DEFERRED 2026-12-23 until finished), confirmed
  with the host **before** money moves
  (`src/lib/shared/pricing.ts` is the one source; a list that
  outgrows 600 is said before payment, cap raised by hand).
- The pass attaches to the **event**, not the person: helper,
  door team, and guests inherit it. A management link never proves
  paid; sign-in method never proves paid; team membership never
  proves paid.
- Channels, manual first: InstaPay / Vodafone Cash (bank /
  Fiverr / PayPal stay recordable for operator-arranged cases).
  A gateway comes later when volume justifies it — not wired,
  do not promise one.
- Activation follows once money has actually arrived and a
  person confirms it. Refund/postponement terms below were
  approved 2026-12-22 and are stated on /pricing and /help.

## Step by step

1. **Host prepares the draft.** Registered host creates the
   event (one draft at full enforce), builds the guest list,
   sees the fitting tier for their billable count. Draft links
   refuse guests kindly; no price copy reaches a guest.
2. **Host requests activation** from the event (funnel request;
   nothing is sent anywhere — the request lands in the operator
   queue). Or the host contacts Shady directly (Fiverr/WhatsApp);
   either way the operator works from the queue/ledger, not
   from screenshots.
3. **Agree amount + channel in writing** (human to human):
   tier cap, founding amount for their shape, channel, and what
   the pass opens. If the guest count may grow past the tier,
   say so now and pick the bigger tier or the hand-raised cap.
4. **Money arrives first.** Operator confirms receipt in the
   channel itself (bank/InstaPay/Fiverr/PayPal balance), never
   from a host-sent screenshot alone. No arrival, no code —
   no exceptions, no "send it now, pay tonight".
5. **Operator issues the one-time code** (operator surface,
   fresh step-up; passkey step-up once enforcing — see
   `docs/operator-passkey-design.md`). The code is bound to
   that account + event + tier cap, hashed at rest, shown once,
   30-day life. Issuing a second live code for the same event
   revokes the first. Record channel + amount actually paid
   (recorded as paid in its currency, never silently converted).
6. **Operator hands the code to the host by hand** (the same
   human channel as payment). Never automatic sending, never
   in a guest-visible place.
7. **Host redeems** while signed in as the owning account:
   code + event must match, billable count must fit the cap —
   a refusal (wrong binding, expired, over cap) consumes
   nothing and the code stays live. Success publishes the
   event in the same step: guest links, door, print, and AI
   go live together.
8. **Verify together, same day:** host opens a guest link and
   the door page; both show the night, no price/lock/
   registration copy (EN+AR). Operator checks the ledger row
   (who paid, cap, channel, date) and the audit trail.
9. **Duplicate = new pass.** Duplicating a published event
   creates a new draft; it never carries entitlement. Existing
   pre-lock events are grandfathered by the backfill, never
   charged retroactively.

## Refunds, revocation, mistakes — approved 2026-12-22

Lock off, no payment taken yet: these terms apply when paid
opening begins, stated on /pricing and /help (one dictionary
source). Execution is operator-manual — nothing auto-refunds
or auto-sends. The platform tracks neither whether the host
sent the link nor a payment date, so the operator verifies
sent/payment/material-failure facts with the host and records
them in the typed audit reason; unverified facts never refund
automatically (`src/lib/shared/refund-policy.ts`).

- **Before publish:** full refund; operator revokes the
  code/pass (audited), draft stays private.
- **Within 14 days of paying, unsent to guests:** full refund.
- **After sending:** free postponement keeping the same link
  and entitlement (re-date, existing span rules), or on
  cancellation the amount held as credit for 12 months —
  recorded in the ledger/audit and honoured by the operator.
  A dedicated credit-return operator action is NOT built yet;
  until paid opening, credit is executed by hand (replacement
  grant/extend, audited) and never promised as automatic.
- **Material platform failure:** full refund, even after
  sending or the night; guests stay protected either way.
- **After publish otherwise:** the night runs; revocation
  never strands guests mid-night.
- **Wrong cap issued:** revoke the live code, issue a corrected
  one (step 5) — never edit a redeemed pass silently; the
  ledger must read as what actually happened.
- **Code leaked/shared:** it only redeems for the bound account
  + event, so a leak alone opens nothing; still, revoke and
  re-issue if the host reports it.
- **Host never redeems:** code expires in 30 days; money held
  is refunded or re-issued by agreement — recorded either way.

## Incident rollback

Any live problem at any stage: `ACCESS_LOCK_MODE=off` in Vercel
env, redeploy, verify guest + door on the demo and one real
night. Grandfather/paid rows sit harmless; today's product
returns. Investigate in `shadow`, re-flip one stage at a time
(`docs/flag-on-readiness.md`). Rollback is never a data edit
under enforce.

## NOT done / not promised

Paymob/Paddle checkout, subscription billing, invoices/tax
paperwork beyond the ledger, commercial register (only if
forced), fees exception (v1.5), and every flag flip itself.
Each is its own gated step; none is implied by this runbook.
