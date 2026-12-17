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
  promised while pricing is undecided. Exact prices and terms
  are stated to appear before any payment (help → refunds), and
  help now answers what starting costs before the refund section.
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

## We finish (no decision needed from Shady)

- Terms page: privacy and help exist, terms do not. Write it in
  EN + AR from real behaviour once pricing wording settles; do
  not invent terms before then.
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

1. **Pricing model** — subscription vs per-event (and the exact
   amounts/bands to show before payment). Until then the site
   promises only that preparing costs nothing.
2. **Domain** — buy/point the custom domain when ready; the
   site currently lives on the Vercel address.
3. **Operator passkey + provider setup** — the sign-in/provider
   choices only the account owner can approve.
4. **R2 payment method** — object storage's free tier still
   needs a payment method on file; adding it is Shady's call.
5. **Support contact** — the email and/or WhatsApp number to
   publish (set as env); the pages already render it the moment
   it exists, and hide it cleanly until then.
6. **RSVP approval choice** — wedding replies: approval queue
   or instant confirmation as the default.
7. **Eyes / phone** — the final visual pass on his phone is the
   design verdict; nothing is called market-ready before it.
