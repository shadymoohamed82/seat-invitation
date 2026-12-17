# Market readiness — launch checklist

Audited 2026-12-17 as a stranger ready to buy: landing, solutions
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
- Pricing honesty today: "start free / preparing costs nothing"
  is the whole promise; no price, model or "free forever" is
  promised while pricing is parked (next section). Exact prices
  and terms are stated to appear before any payment (help →
  refunds), and help now answers what starting costs before the
  refund section. Nothing on the market face implies a pricing
  decision is needed now.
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

## Pricing and domain — parked until the launch decision

Shady's word (2026-12-17): pricing and domain details are not
for now; we research, decide what we can, and bring him the
whole picture at the end in plain words. The plain-Arabic map
is `docs/decisions-plain.md`. Until the commercial launch
decision:

- The platform works fully without either: it lives on its
  current Vercel address, preparing an event costs nothing, and
  no development or demo step waits on a price or a domain.
- No lock blocks anyone: the access-lock / paid-opening funnel
  is built but its flag stays OFF (the funnel page does not
  exist while off), so no customer meets a lock and no price
  is shown. Guest and door surfaces never show price, lock or
  registration in any stage.
- No price is invented or promised: internal tier bands in code
  are not a customer promise and are not announced; they get
  re-checked in the launch research before anything is shown.
  The billing shape (subscription vs per-event) is ours to
  research and propose — the entitlement design already allows
  either without a rebuild.
- Domain mechanics (pointing, certificate, redirects so no old
  link breaks) are engineering, never a question for Shady.
- Exactly two things return to Shady, at launch only, presented
  ready to choose: the final amounts a customer pays (our
  researched proposal with its reasons; he approves or adjusts)
  and the domain name (a short list of actually-available names
  with their prices at that time). Nothing is bought, announced
  or switched on before that.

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
- Contact-dependent copy ("tell us" in refunds, lost reset
  code) becomes fully honest only once the support contact
  below is set; until then no channel is faked.
- Final stranger pass on the live site after the last push:
  every market link clicked, EN + AR, phone + desktop.

## Only Shady (decisions and inputs, nothing engineering)

Pricing amounts and the domain name are deliberately NOT on
this active list — they are parked until the launch decision
(section above; plain map in `docs/decisions-plain.md`), and
nothing waits on them. What remains his, each asked plainly,
one at a time, when its moment comes:

1. **Operator passkey + provider setup** — the sign-in/provider
   choices only the account owner can approve.
2. **R2 payment method** — object storage's free tier still
   needs a payment method on file; adding it is Shady's call.
3. **Support contact** — the email and/or WhatsApp number to
   publish (set as env); the pages already render it the moment
   it exists, and hide it cleanly until then.
4. **RSVP approval choice** — wedding replies: approval queue
   or instant confirmation as the default.
5. **Eyes / phone** — the final visual pass on his phone is the
   design verdict; nothing is called market-ready before it.
