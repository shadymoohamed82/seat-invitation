# Market readiness — launch checklist

Audited 2026-12-17, pricing/demo sections refreshed 2026-12-21, as a stranger ready to buy: landing, solutions
(incl. Egypt occasions), templates + live samples, help, privacy.
Rule throughout: trust before features, proof we can show beats
proof we claim — no invented clients, testimonials, counts,
scarcity, prices or addresses anywhere on the market face.

## Done (verified in code, pinned by tests)

- Every static internal link on the market surfaces resolves to a
  real route; home anchors (`#clients`, `#calendar`, `#my-halls`,
  `#team`, `#repeat`, `#signin`) exist signed-out and signed-in.
  No dead, placeholder, lorem or "coming soon" copy.
- No invented claims: solution/landing copy names only real,
  independent opt-ins; the one live proof is the labelled sample
  (no account to look, sample guests labelled, resets daily —
  the daily demo reset cron is real).
- Pricing honesty today: hybrid shape approved by Shady 2026-12-21, founding amounts approved 2026-12-22, then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then: Entry EGP 699 / Complete EGP 1,999 once per occasion, done-for-you EGP 4,999 total, organizers EGP 2,999 per event, venues EGP 2,499 a month only after a free pilot; free build/preview, amount confirmed before manual InstaPay/Vodafone Cash payment, gateway later. Founding test amounts are not final-forever prices and no amount gates a feature in code; the access lock stays off and no payment is taken yet. /pricing states it; help
  answers what starting costs and links there. Refund terms
  approved 2026-12-22 (full before publish; full within 14 days
  of paying while unsent; after sending, free postponement on
  the same link/entitlement or 12-month credit on cancellation;
  full on material platform failure) render on both pages from
  one dictionary source, lock-off truth included, operator-
  manual execution. No "free forever", checkout or gateway
  promise is made.
- Help + privacy are linked where a stranger decides: landing,
  signed-out home, sign-in, solutions, template gallery and live
  samples.
- Support contact is env-gated (`NEXT_PUBLIC_SUPPORT_EMAIL` /
  `NEXT_PUBLIC_SUPPORT_WHATSAPP`): unset renders no contact line
  at all — never an invented address.
- Templates are editable (names, photos, section by section) and
  the sample journey says so; named-person invitations exist
  beside the one-link-for-all choice; counters speak in plain
  words with units. Verified, not redone.
- Privacy copy maps to real behaviour (account-scoped data,
  guest links without accounts, nothing sent automatically,
  export/erasure in profile). Robots/sitemap expose only the
  public face; structured data carries no offers, ratings or
  contact claims.

## Proof status — what is proven, what is not (2026-12-17)

The full map is the test inventory in
`docs/comprehensive-testing.md` (code: `scripts/test-inventory.ts`,
gate: `tests/test-inventory-gate.test.ts`). Plainly: push/PR CI
proves types, unit suite, SQLite concurrency, build+bundle,
backup drill, real-Postgres races, OpenAPI contract, and
Lighthouse accessibility/best-practices (performance/SEO still
warn). Not proven today, and never implied by green tests:
k6 night-300 load, committed visual baselines, backup
cadence/off-site copy, Neon PITR drill, Sentry/uptime alerting
(hooks OFF, Shady's console setup deferred), coverage (no tool
exists), and Shady's real-phone pass. Marketing entry also needs
a green final-head CI + live health on the same commit; a red CI
head fails entry however green local runs look.

## Pricing: founding amounts reopened, pricing DEFERRED 2026-12-23 until finished; domain still parked

Shady approved the hybrid pricing shape 2026-12-21 and the exact
founding amounts 2026-12-22 (above), then reopened 2026-12-22 19:24 EET — live test amounts only, pricing DEFERRED by Shady 2026-12-23 until the platform is finished, then costs recalculated before final amounts (organizer core, invitations niche, unit economics owed); no price/lock change before then. Domain remains parked until its own decision.
The plain-Arabic map is `docs/decisions-plain.md`. Until final
amounts are set from conversion evidence:

- The platform works fully meanwhile: it lives on its current
  Vercel address, building and previewing are free, and no demo
  step waits on a final price or a domain.
- No lock blocks anyone: the access-lock flag is NOT flipped by
  the pricing decision, so no customer meets a lock wall. Guest
  and door surfaces never show price, lock or registration.
- No final price is invented or promised: internal organizer
  guest-cap tiers in code are not a customer promise; only the
  labelled EGP founding amounts are announced, confirmed
  before manual payment.
- Domain mechanics (pointing, certificate, redirects so no old
  link breaks) are engineering, never a question for Shady.
- Final amounts (from founding-amount conversion evidence) and the
  domain name return to Shady as single decisions. Nothing is
  bought or switched on before those.

## We finish (no decision needed from Shady)

- Terms page: privacy and help exist, terms do not. Write it in
  EN + AR from real behaviour once the parked pricing decision
  lands at launch; do not invent terms before then.
- Before any flag flips, re-check the market claims that depend
  on it (team permissions, link lifetime, paid opening): copy
  must never sell a capability that is still switched off.
- Register-first clarity: the sign-in form defaults to
  "welcome back"; a brand-new visitor should meet create-account
  as plainly as sign-in.
- Contact-dependent copy (refund cases, lost reset
  code) becomes fully honest only once the support contact
  below is set; until then no channel is faked.
- Final stranger pass on the live site after the last push:
  every market link clicked, EN + AR, phone + desktop.

## Only Shady (decisions and inputs, nothing engineering)

The corrected business model is DEFERRED by Shady 2026-12-23 until the platform is finished — NOT an open decision ask now:
founding amounts were approved 2026-12-22, then reopened 19:24 EET
(live test amounts only, pricing DEFERRED 2026-12-23 until the platform is finished; plain map in
`docs/decisions-plain.md`); no price/lock change before then.
The domain name is a separate decision.
What remains his, each asked plainly,
one at a time, when its moment comes:

1. **Operator passkey + provider setup** — the sign-in/provider
   choices only the account owner can approve.
2. **R2 payment method** — object storage's free tier still
   needs a payment method on file; adding it is Shady's call.
3. **Support contact** — the email and/or WhatsApp number to
   publish (set as env); the pages already render it the moment
   it exists, and hide it cleanly until then.
4. **Eyes / phone** — the final visual pass on his phone is the
   design verdict; nothing is called market-ready before it.

RSVP confirmation is SETTLED case-based (2026-12-22) — instant
by default, approval queue an organizer opt-in, named guests
always instant — and is not an open decision for Shady.
