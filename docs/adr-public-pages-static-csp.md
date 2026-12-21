# ADR — Public pages: static/ISR vs CSP nonce (Transform5)

Status: accepted for Transform5 (2026-12-21). Base `fffd9fb`, CI #450.
Scope: landing `/`, `/help`, `/privacy`, `/solutions*`, `/templates`.
Constants honoured: security first, no automatic sending, no
`CRON_SECRET`/env/secrets touched, no test data on live, EN/AR
purity, no paid services, teddy/pill untouched, no secret host link.

## Context — root cause, traced

30 page files exported `force-dynamic`, but deleting that line
alone makes nothing static. Two deeper forces make every document
dynamic today:

1. **The root layout reads request state.** `src/app/layout.tsx`
   calls `cookies()` (language → `<html lang dir>`, dictionary,
   metadata) and `headers()` (`x-nonce` for the theme + JSON-LD
   scripts). In Next.js App Router, a dynamic API in the root
   layout opts the whole tree into dynamic rendering. Each public
   page also reads the language cookie itself, and solutions pages
   read `x-nonce` for their JSON-LD block.
2. **The CSP nonce is per-request by definition.** Middleware
   mints a fresh nonce, Next stamps it on its own scripts, and
   `script-src 'self' 'nonce-…' 'strict-dynamic'` needs no
   `'unsafe-inline'`. A prerendered page is built with no request,
   so there is no nonce to stamp; serving cached HTML with a
   reused nonce would make the nonce predictable to anyone who
   fetched the page once — that is a weakened CSP wearing a
   static costume. Next.js documents the same incompatibility:
   nonce CSP disables static optimization, ISR and Partial
   Prerendering (PPR's static shell scripts carry no nonce, so
   the client runtime is blocked).

Language compounds it: one URL serves EN or AR by cookie, with
`?lang=ar` honoured per-request by middleware for hreflang.
`force-static` would prerender the default language once and
serve English to Arabic visitors and to the `?lang=ar` crawler
alternate — breaking EN/AR copy parity and hreflang honesty.

## Decision (Transform5 — the safe subset)

Keep the nonce CSP exactly as-is on every document. Ship the
performance that does not require weakening it:

- Delete the redundant `force-dynamic` from the eight owned
  public pages (landing, help, privacy, solutions index/slug/
  Egypt/Egypt-occasion, templates). They remain dynamic via
  cookie + nonce — stated plainly, not disguised — but the
  directive also disabled the Data Cache, and removing it is the
  prerequisite for any future static split.
- Landing demo card: a minimal projection (demo id/name/date +
  venue id/name/five theme colours) through
  `unstable_cache(..., { revalidate: 300, tags: ["landing-demo"] })`.
  Two DB queries per stranger become at most one pair per five
  minutes per instance. Scope is unchanged (`listVisibleEvents(null)`
  is demo-only in SQL); guest counts, layouts and photos never
  enter the cache. Bounded staleness: after the daily demo reset
  the card may show the previous sample date for ≤300 s.
- Templates already read an in-memory cached builtin list; help,
  privacy and solutions copy are pure constants. No DB cost
  remains on those pages — their cost is SSR itself.

Explicitly rejected, with reasons:

- **`'unsafe-inline'` in script-src** to unlock static: removes
  the XSS boundary the nonce exists for. Never.
- **CDN/ISR caching of nonce HTML** (`s-maxage` on documents):
  nonce reuse across visitors + language-cookie cache poisoning
  (an AR response served to an EN visitor). Never.
- **PPR (`experimental.ppr`)**: static-shell scripts have no
  nonce and are blocked by our own CSP; hydration breaks.
- **Hash-based CSP today**: inline scripts include Next's flight
  data, whose content changes whenever any chunk hash changes.
  Hashes would need a post-build extraction manifest fed back
  into middleware — a two-pass build whose failure mode is
  "every inline script blocked, page dead", diverging between
  local, CI and Vercel builds. Reliability and maintainability
  cost (Kleppmann: prefer systems whose failure modes are
  boring) outweighs the SSR saving at current traffic.
- **Experimental SRI** (`experimental.sri`): hashes external JS
  files only; it does not cover inline flight/theme scripts, so
  it cannot replace the nonce for script-src on its own, and it
  is an experimental flag on the security boundary.
- **Client-side language island** (static EN shell, swap to AR
  after hydration): Arabic visitors and crawlers get English
  first paint/HTML; hreflang alternate would lie. Rejected on
  guest-experience and SEO honesty, not just engineering.

## Tradeoffs (Kleppmann: reliability, scalability, maintainability)

- Reliability: nonce CSP fails closed and identically on every
  route; no build-order coupling, no manifest to go stale.
- Scalability: public SSR is stateless and horizontally
  scalable; the one DB cost on the stranger path is now cached.
  Measured headroom already exists (invitation page ~75 req/s,
  guest preview ~225 req/s, 2026-12-18/19) — SSR of pure-copy
  pages is not the bottleneck at launch scale.
- Maintainability: one CSP shape, one layout, one language
  mechanism. The static split below is a known, bounded project
  instead of a fragile hash pipeline.

## Phase 2 — Transform6 progress + how full static is reached

Prepared 2026-12-21 (provisional until pushed, CI-green and live-verified) (Transform6): public language URLs are real —
`/ar/…` and `/en/…` canonicals, Arabic `x-default`, one 307
negotiation for unprefixed arrivals (cookie →
Accept-Language → Arabic default; internal links carry the
prefix explicitly, never inferred — no-referrer), legacy `?lang=` redirected to
the prefixed canonical, toggle navigates between twin URLs.
Rendering is still dynamic per request under the nonce CSP;
**static is not claimed**.

**Spike verdict (2026-12-21, head `25d2af3`):** two clean
production builds (exit 0 both) produced identical hash
manifests — manifest `{}` — because zero prerendered HTML
exists under `.next/server/app` (0 `.html` files; public
routes `/`, `/templates`, `/help`, `/privacy`, `/solutions`
all `ƒ` dynamic in both route tables; only `/llms.txt`,
`/robots.txt`, `/sitemap.xml` are `○` and the solutions
detail shells `●` with no HTML artifact). There is literally
nothing to hash until the root-layout split (phase 2 step 1)
creates a static group, so a hash policy today would be a
policy over an empty set. Decision per spec §5.4 default:
**stay dynamic-nonce**; security gate wins over static. The
spike re-runs on the first static route the split produces,
with zero-console-violation EN+AR proof and independent
security review before any hash policy is enforced.

When stranger traffic or LCP numbers justify it, in order:

1. Split the root layout into route groups with multiple root
   layouts: `app/(public)/[lang]/…` (static, `generateStaticParams`
   for `en|ar`, no `cookies()`/`headers()` anywhere in the tree)
   and `app/(app)/…` (today's dynamic layout). This moves every
   page file — a coordinator-owned, whole-tree change that must
   not collide with parallel slices, which is why it is not
   Transform5.
2. ~~Middleware rewrites public URLs to the language segment~~
   Done in Transform6 as visible prefixed canonicals (above),
   which is the shareable-URL shape hreflang wants.
3. CSP for the static group only: evaluate hash-based script-src
   (theme script is deterministic; flight-data hashes per
   route+language) behind `Content-Security-Policy-Report-Only`
   first, with a build-time hash extraction step proven in CI
   before enforcement. Dynamic group keeps the nonce. If hashes
   prove brittle in report-only, keep nonce everywhere and accept
   SSR — security gate wins over static.
4. Acceptance then: build table shows `○`/`●` for public routes,
   EN/AR copy identical, hreflang/canonical unchanged, CSP not
   weakened (test-proven), LCP before/after in numbers.

Revisit triggers: p75 stranger LCP > 2.5 s lab-measured on
public pages, SSR cost visible in Vercel usage, or Next.js
shipping a supported static+strict-CSP mechanism (SRI leaving
experimental with inline coverage).

## Consequences

- Build output in Transform5: landing/help/privacy/solutions
  index/Egypt index/templates still `ƒ` (dynamic);
  `/solutions/[slug]` and `/solutions/egypt/[occasion]` now show
  `●` (SSG) because their `generateStaticParams` is no longer
  overridden by `force-dynamic`. Runtime-verified 2026-12-21:
  those routes still render per request (fresh nonce matching
  all script tags, `Cache-Control: private, no-store`, cookie
  and `?lang=ar` both serve Arabic RTL) — the `●` is a
  prerendered param shell, not static serving, and must not be
  claimed as ISR/static until phase 2 lands.
- Stranger landing cost drops to cached data + SSR; no copy,
  metadata, hreflang or CSP change reaches a visitor.
- `tests/transform5-public-perf.test.ts` pins: no
  `force-dynamic`/`force-static` on owned public pages, the
  cached demo projection, fresh-nonce strict CSP from middleware,
  and unchanged hreflang shape.
