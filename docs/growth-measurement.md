# Growth measurement — privacy-safe funnel and sources

## Spec card — conversion funnel (2026-12-21, Egypt beachhead)

Behaviour: Shady can read visit -> signup -> create occasion ->
publish -> pay for one aligned period, per language and entry
source, with no person-level data anywhere. Non-goals: no
cross-page attribution persistence (consent decision still
Shady's), no custom analytics events, no third-party tracker
beyond the existing free Vercel pageview door, no new page
(the operator overview is the read surface), no price claim.

Event taxonomy (exact names; properties are buckets only):

| Event | Fires where | Properties |
| --- | --- | --- |
| pageview `landing` | `/`, `/ar`, `/en` | bucketed utm_source/medium/campaign-theme |
| pageview `discovery` | `/templates`, `/solutions*` (+ `/ar`/`/en` forms) | buckets + persona word on templates |
| pageview `create` | `/studio`, `/events/new`, `/halls/new` | buckets (+ persona on events/new) |
| pageview `account` | `/home` | buckets |
| pageview `publish` | `/events/[id]/open` | none (never attributed) |
| milestone `signups` | operator overview, accounts created in 30d | count only |
| milestone `creators` / `occasionsCreated` | distinct owners / occasions created in 30d, demo out | count only |
| milestone `published` | occasions with published_at in 30d, demo/cancelled out | count only |
| milestone `paidPasses` + revenue by currency | passes granted in 30d carrying a price, refunded/revoked out | count + minor-unit sum per currency |

No guest name, token, entry code, email, phone, event id or
free text is a property of any event. Dedupe/idempotency:
pageviews are counted by the analytics door (cookieless daily
hash); milestones are row counts over existing timestamps, so
re-reading never double-counts and no counter table exists to
drift. Consent/privacy: cookieless aggregate pageviews and
counts-only operator aggregates; first-touch persistence stays
off until Shady decides it. Reading it: Vercel Analytics by
reported path (language prefix kept: `/ar` vs `/en`) for visit
stages and source mix; operator overview "Last 30 days, signup
to paid" for milestone actuals. Window counts are not a cohort
(a creator may have signed up earlier); stage ratios are
directional, never a person-level conversion rate.

Root cause fixed in this slice: Transform6 moved the public
face to `/ar|/en` URLs but the analytics redactor and growth
buckets never followed, so Arabic-default landing/discovery
traffic bucketed as `/[other]` and its UTM/persona attribution
was dropped — the beachhead funnel was blind exactly where it
matters. `/studio` and `/solutions/egypt*` also bucketed as
other. A prefixed non-public path still fails closed.

Base 5cb92b6 (CI 311), slice agentic4-c. One pure leaf owns the
vocabulary: `src/lib/shared/growth-funnel.ts`. The only wiring is
`redactAnalyticsUrl` (`src/lib/shared/analytics-url.ts`), which
already rebuilds every pageview URL before the existing Vercel
Web Analytics door sends it. No flag flips, no custom events, no
new storage, no price or claim is introduced anywhere.

## Audit: what existed before this slice

- **Visitor analytics:** Vercel Web Analytics pageviews only,
  through the single `SiteAnalytics` wrapper. `beforeSend`
  redacts each URL to its route template (`/invite/[token]`,
  `/events/[id]`, `/[other]` for anything unknown) and dropped
  the entire query string — so a tagged campaign link and a bare
  visit were indistinguishable, and templates/solutions traffic
  could not be split by persona door. A test enforces exactly
  one analytics door and no custom events.
- **Conversion actuals:** the operator overview
  (`src/features/access/operator-overview.ts`) already counts, in
  aggregate only and demo-excluded: accounts (total, new 7d/30d),
  events (total, new 30d, published, drafts, by type) and
  activation requests awaiting. That is the truth for signups,
  creations and publishes — but it carries no source, and
  pageviews carried no funnel shape. The two could not be read
  together as landing -> discovery -> create -> account ->
  publish.
- **Referrer:** the global `Referrer-Policy: no-referrer` header
  deliberately closes the referrer leg, so source measurement
  must come from tagged links (UTM), never from referrer data.

## The funnel

Pageview stages, in order. Each stage is a set of redacted route
templates, so a stage count is pageviews, not people: one person
can view a stage several times, stages admit direct entry (a
shared templates link skips landing), and a later stage can
exceed an earlier one. Ratios are therefore directional signals
for the operator, never a person-level conversion rate.

| Stage | Routes | Reads as |
| --- | --- | --- |
| landing | `/` | arrived at the front door |
| discovery | `/templates`, `/templates/sample/[key]`, `/solutions`, `/solutions/[slug]` | looking at templates or a persona solution |
| create | `/events/new`, `/halls/new` | started creating an event or hall |
| account | `/home` | reached the sign-in / register wall (a proxy: signed-in hosts also land here; signup completion itself is the operator overview's new-accounts count) |
| publish | `/events/[id]/open` | reached the publish funnel (only exists while the access funnel flag is on; while it is off this stage reads near zero and published/drafts in the operator overview is the publish truth) |

Everything else is counted apart and never converted: `trust`
(help/privacy/docs), `organizer` (dashboard, guests, settings,
profile, team), `guest-door` (invitations, door, check-in — a
guest opening an invitation is not a marketing conversion and
their journey is not growth-measured), `operator`, and `other`
(anything unrecognised, including unredacted raw paths fed to
the aggregator by mistake).

`summarizeGrowthFunnel` turns stage counts into share-of-landing
and step-from-previous ratios; `summarizeGrowthPageviews` does
the whole read from pageview rows grouped by redacted route.
Both are pure and source-agnostic: feed them an analytics export
today, or server-side aggregate counters later, unchanged.

## Sources: UTM, redacted to buckets

On growth entry routes only (landing, discovery, create,
account), the reported pageview URL now keeps attribution as
fixed-vocabulary buckets. Raw values never leave the browser:

- `utm_source` -> a source bucket (`google`, `bing`,
  `search-other`, `facebook`, `instagram`, `meta`, `whatsapp`,
  `tiktok`, `youtube`, `social-other`, `email`, `qr`,
  `partner`, `referral`, `direct`, `other`). Aliases fold:
  `fb`, `www.facebook.com` and `facebook-ads` are all
  `facebook`; anything unrecognised is `other`.
- `utm_medium` -> `organic`, `paid`, `social`, `email`,
  `referral`, `offline` or `other`. Medium is never inferred
  from source; an absent medium stays `other` rather than
  inventing one.
- `utm_campaign` -> a coarse theme only (`weddings`,
  `companies`, `conferences`, `venues`, `templates`, `demo`,
  `launch`, `expo`, `partner`, `seasonal`, `birthday`,
  `graduation`, `other`). Names and dates in a campaign value
  are dropped; only the theme word survives.
- `utm_term` and `utm_content` are dropped unread — keywords
  and creative names are where personal data hides.
- `persona` survives on `/templates` and `/events/new` only,
  and only as one of `weddings`, `halls`, `conferences`,
  `companies`, so discovery and create can be read per world.

Guest, door, organizer, publish and operator routes carry no
query at all, exactly as before, so attribution can never be
correlated with a known event or a guest link. With no UTM and
no persona word, reported URLs are byte-identical to before
this slice.

### Tagging links (operator convention)

Tag every link you share, with theme words in the campaign:

- `/?utm_source=whatsapp&utm_medium=social&utm_campaign=wedding-launch`
  reports as `utm_source=whatsapp&utm_medium=social&utm_campaign=weddings`.
- `/solutions/conferences?utm_source=google&utm_medium=cpc&utm_campaign=conference-expo`
  reports as `utm_source=google&utm_medium=paid&utm_campaign=conferences`
  on the `/solutions/[slug]` template.
- A printed QR code: `utm_source=qr&utm_medium=print&utm_campaign=venues-demo`.

Never put a person's name, email, phone or an event id in a UTM
value. The bucketer would drop it, but the raw link itself still
travels wherever you paste it.

## Privacy rules

- **No person-level data.** No ids, names, emails, phones,
  tokens or free text enter or leave the leaf; outputs are
  bucket words and aggregate counts. A source guard in the test
  suite bans storage, network and person fields in the leaf.
- **Small-cell suppression.** A positive count below 5 is
  reported as suppressed (null), and any ratio touching a
  suppressed cell is null rather than estimated. Zero is shown
  as zero; it singles nobody out.
- **No cross-page attribution.** There is deliberately no
  first-touch persistence (no cookie, no web storage): a source
  is measured at the entry stage it landed on, not stitched to
  a later signup or publish. Per-source downstream conversion
  would need that persistence plus a consent and privacy-copy
  decision — it is a product decision for Shady, not a default
  this slice takes.
- **One analytics door.** Still pageviews only through
  `SiteAnalytics`; the existing test that forbids custom events
  and second doors stands unchanged.

## Reading the numbers

1. In Vercel Web Analytics, pageviews by reported path give the
   stage counts (sum the discovery templates, and so on); the
   bucketed `utm_*` query on entry paths gives the source mix
   per entry stage, and `persona=` splits templates/create by
   world.
2. In the operator overview, new accounts (7d/30d), new events
   (30d), published vs drafts and awaiting activation are the
   signup/create/publish actuals the pageview proxies point at.
3. For an export or a future counter feed,
   `summarizeGrowthPageviews` produces the suppressed,
   operator-safe summary in one call.

## Deliberately not done

- **No server-side milestone counter table.** Milestones are
  derived at read time from existing timestamps (operator
  overview `funnel30d`); a daily-counter table with bucketed
  source would need the persistence/consent decision first and
  is not smuggled in. Deleted instead of added: the separate
  all-time totals remain for posture, the windowed funnel is
  the conversion read — one surface, no new page.
- **No custom analytics events.** They would break the one-door
  rule deliberately; pageview templates already separate every
  funnel stage.
- **No new dashboard page.** The funnel read lives inside the
  existing operator overview section, EN + AR.
- **No invented numbers.** Nothing here claims traffic, users,
  conversion or revenue; the first real reading is the first
  number that exists.

## Verify

`npx vitest run tests/agentic4-c-growth.test.ts
tests/analytics-url.test.ts` and `npx tsc --noEmit`. After a
push, visit `/?utm_source=google&utm_medium=cpc` and confirm
the analytics pageview path carries only the bucketed query,
and that an invitation link with UTM parameters reports the
bare `/invite/[token]` template.
