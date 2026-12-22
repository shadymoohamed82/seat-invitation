# SEO / AEO / GEO — how search and AI answers find Seat Invitation

Base 22b9b94, slice agentic-c; solution pages added agentic3-c
(base 38a8436); Egyptian local occasion pages added agentic5-c
(base 6dfccf9); AI crawler policy + llms.txt added
seo-discovery (base 193006d, 2026-12-17). One leaf builds every public signal:
`src/lib/shared/seo.ts` (canonical, hreflang, structured data),
consumed by the root layout, public-page metadata, `robots.ts`
and `sitemap.ts`, so the four can never drift apart.

## What exists now

- **Canonical + hreflang (EN/AR).** Transform6: the URL owns the
  language on the public face — `/en/…` and `/ar/…` canonicals,
  `x-default` Arabic (Egypt + Gulf first market). Unprefixed
  arrivals negotiate once in middleware (referer prefix →
  cookie → Accept-Language → Arabic) via 307; legacy `?lang=`
  links redirect to the prefixed canonical; a shared `/ar` link
  never flips the visitor's saved cookie. Every public page
  (`/`, `/help`, `/privacy`, `/pricing`, `/templates`, `/docs`,
  the solutions and Egyptian local pages) declares a
  self-canonical in the served language plus the reciprocal
  EN/AR/x-default set, in both the head and the sitemap.
  Persona doors (`/templates?persona=…`) canonicalise to the one
  gallery. The solution pages (below) follow the same rule.
- **Structured data (JSON-LD).** The root layout emits one
  `@graph`: `WebSite` + `Organization` + `WebApplication`, with
  both brand names (served name + `alternateName`), the existing
  meta description, `inLanguage: [en, ar]` and the seal image.
  Nothing is invented: **no offers/price in structured data** (EGP founding amounts on /pricing are not final-forever prices),
  **no rating/review** (none exist — so no software rich result
  until real, visible reviews exist), no `sameAs` profiles, no
  address or contact. AEO/GEO answers can cite the entity, its
  two names and what it does, truthfully.
- **Robots.** The search/answer crawlers in `SEARCH_CRAWLERS`
  (seo.ts) are named explicitly beside `*`, so a future wildcard
  change cannot silently drop the site from search or AI answers;
  training crawlers are refused (policy section below). A named
  group replaces `*` for that crawler (RFC 9309), so each group
  repeats the full disallow list (`PRIVATE_PATHS` +
  `NON_INDEXED_PATHS` in seo.ts — api, invite, door, checkin,
  events, home, operator, team, halls, agent, automation,
  prepared, settings, template samples). Only `PUBLIC_PATHS`
  are allowed; guest/door/host surfaces stay unindexed even if a
  link is pasted somewhere public.
- **Sitemap.** Public pages only, one entry per language URL,
  each with the EN/AR/x-default group matching the head.
- **Open Graph.** One helper builds every share card:
  `publicShareMetadata` in seo.ts (`og:type`, `og:site_name`,
  `og:locale` + alternate en_US / ar_EG, title, description,
  seal image, Twitter large card). Root layout, templates,
  pricing, help, privacy, docs, all solutions/Egyptian pages
  and both invite metadata surfaces spread it — a page-level
  openGraph object replaces the root one in Next merging, so a
  hand-rolled partial card silently dropped title/description/
  image from chat previews; none remain (pinned by
  `tests/cohesion22-system.test.ts`).
- **Semantics/a11y (safe fixes).** The landing and trust-page
  footer `<nav>` landmarks now carry an accessible label
  (`menuMore`, existing copy in both languages), matching every
  other nav. Audit found the rest already sound: one `<h1>` per
  public page, `<main>` landmarks, skip link, `lang`/`dir` set
  server-side, labelled sections/navs on templates and docs.

## Solution pages (agentic3-c)

One discoverable page per persona world, so a searcher or an AI
answer lands in their own world instead of the generic landing:
`/solutions/weddings`, `/solutions/companies`,
`/solutions/conferences`, `/solutions/venues`, plus the quiet
`/solutions` index (the deliberate all-worlds door, like the
all-templates gallery). Copy is page-local in
`src/lib/shared/solutions.ts` — the i18n dictionaries sit at
their shrink-only line caps, so new copy lives beside the pages
and is held to the same EN/AR purity rule by
`tests/agentic3-c-solutions.test.ts` (EN no Arabic; AR no Latin
beyond the QR code format).

- **Each world its own page.** Own photo band, own vocabulary,
  one gold next step into that persona's own template door
  (venues into my-halls), the live sample as a quiet link.
  Other worlds appear only in the quiet footer switch, the
  template-door precedent. The index carries no gold CTA:
  choosing a world is its one next step.
- **Metadata.** Per-world title/description in the served
  language, self-canonical, reciprocal EN/AR/x-default
  hreflang, OG/Twitter with `ar_EG`/`en_US` locales — the same
  `alternatesFor`/`ogLocale` leaf as every public page.
- **Structured data.** `WebPage` + `Service` + `FAQPage` +
  `BreadcrumbList` per world (`solutionStructuredData` in
  seo.ts), `WebPage` + `ItemList` + `BreadcrumbList` on the
  index. Built only from visible copy: the FAQ schema is the
  rendered FAQ verbatim, `Service.areaServed` is Egypt (the
  country each page names, in both languages), provider and
  website reference the root graph `@id`s. Still no
  offers/price, rating/review, address, phone or `sameAs` —
  none exist to claim. Egyptian local relevance is who the
  product serves and its two languages, never a fake office
  or review.
- **Persona truth in copy.** Wedding default stated as
  confirmation-only with one link; hall/seating/meals/QR named
  as independent choices everywhere; sending always the
  organizer's own tap, never automatic; guests never need an
  account. No price, testimonial, client or count claims.
- **Internal linking.** Quiet footer link from the landing
  (no second gold CTA) and from the templates switch/gallery;
  breadcrumbs and the footer switch link the worlds together;
  sitemap entries carry no priority/changeFrequency (honesty note below); robots
  allows them via `PUBLIC_PATHS` for every named crawler,
  private disallows unchanged.
- **Semantics/a11y.** One `<main>`, one `<h1>`, h2 sections,
  h3 questions, ordered steps, labelled breadcrumb/footer
  navs, `aria-current` on the breadcrumb leaf.

## Egyptian local occasion pages (agentic5-c)

The four worlds answer "what kind of organizer am I?"; an
Egyptian couple searches for the night itself. Three pages under
`/solutions/egypt/` — `engagement`, `katb-kitab`, `henna` — plus
their quiet index, copy in `src/lib/shared/local-solutions.ts`
(page-local; i18n caps untouched at en 3485 / ar 3317, same
purity rule enforced by `tests/agentic5-c-local-seo.test.ts`).

- **Each night its own world.** Own starter, live sample, photo
  band and occasion shape; one gold step into creation with that
  occasion's starter pre-loaded, sample quiet beside it. The
  shared `SolutionView` renders worlds and local occasions, so
  semantics and persona purity cannot drift. Other worlds appear
  only in the quiet footer switch, which now also links the
  Egypt index from every solution page.
- **Local means occasions and language, not a fake address.**
  No city pages and no city claims: the product serves Egypt
  from the web and keeps no office in any city, so per-city
  pages would be doorway pages claiming a presence that does
  not exist. `Service.areaServed` stays Egypt, in the served
  language; still no offers/price, rating/review, address,
  phone or `sameAs`.
- **Persona truth.** Confirmation-only default and one link the
  couple sends themselves on all three; hall view, seating,
  meals and QR named only as independent choices; guests never
  need an account. The weddings and katb kitab pages now also
  answer the separate men's/women's halls question — a real
  feature (own name, guests and door team per hall, wrong-hall
  guests guided), stated in the visible FAQ and therefore in
  the FAQ schema verbatim.
- **Signals.** Same leaf as every public page: self-canonical
  in the served language, reciprocal EN/AR/x-default hreflang
  in head and sitemap,
  OG/Twitter `ar_EG`/`en_US`, robots allow via `PUBLIC_PATHS`
  for every named crawler, private disallows unchanged.
  Breadcrumbs run Home › Solutions › Occasions in Egypt › the
  night, visible and in JSON-LD alike; the index carries
  `WebPage` + `ItemList` + `BreadcrumbList`.

## Canonical host

Every absolute URL above is built from `siteBase()`
(`src/lib/shared/site-url.ts`), whose host is the stable
production domain — `https://seat-invitation.vercel.app` today.
Precedence: an explicit `NEXT_PUBLIC_SITE_URL` (set it only when
a custom domain becomes the canonical; loopback/invalid values
are ignored in production), else Vercel's
`VERCEL_PROJECT_PRODUCTION_URL` (the stable production domain,
also set on previews, so previews canonicalise to production),
else the known production domain as fallback. The
per-deployment host variable is never used: it is unique to
each deployment, production included, so canonical, hreflang,
JSON-LD, the robots sitemap line and every sitemap entry would
point at a throwaway `seat-invitation-<hash>-<scope>.vercel.app`
URL that changes on each push. Pinned by the canonical-host
tests in `tests/agentic-c-seo.test.ts`.

## Deliberately not done

- **Training crawlers** are now decided (seo-discovery below):
  refused, reversibly, under Shady's standing delegation.
- **No HowTo markup**: the solution steps are visible, but
  HowTo rich results are retired for most sites; the steps stay
  plain semantic HTML an answer engine can read. FAQ markup
  exists only where a visible FAQ exists (the solution pages),
  verbatim.
- **No MCP changes**: the disjoint agent/MCP slice owns that
  surface; `llms.txt` landed in seo-discovery below and states
  plainly that MCP is not publicly exposed.
- **No price, rating, testimonial or profile claims** anywhere in
  metadata — market-stage truth, same rule as the landing proof
  frame.

## Verify after push

Fetch `/robots.txt` and `/sitemap.xml` live; view source on `/ar`,
`/en/solutions/weddings`, `/ar/solutions/egypt/katb-kitab` and
`/ar/solutions/weddings` for
canonical/hreflang/JSON-LD and Arabic
`<html lang="ar" dir="rtl">`; run Google's Rich Results Test
(expect WebSite/Organization and the solution FAQ/Breadcrumb
detected, no software rich result — that absence is the honest
state until real reviews exist).

## AI crawler policy + llms.txt (seo-discovery, 2026-12-17)

Shady asked for best practice per topic with no randomness and
delegated the decisions; every token below was verified against
its operator's own documentation in December 2026 (sources at
the end). The policy lives in `src/lib/shared/seo.ts`
(`SEARCH_CRAWLERS` / `TRAINING_CRAWLERS`) and `robots.ts` only
renders it, so flipping any half is one edit.

- **Answer/search bots allowed the public face**: `Googlebot`,
  `Bingbot`, `Applebot` (Siri/Spotlight/Safari suggestions),
  `OAI-SearchBot` + `ChatGPT-User` (ChatGPT search + a fetch a
  person asked for), `Claude-SearchBot` + `Claude-User`,
  `PerplexityBot` + `Perplexity-User`, `Meta-WebIndexer`
  (Meta AI citations) + `Meta-ExternalFetcher`. Each named
  group repeats the full disallow list (RFC 9309: a named
  group replaces `*`). Some user-triggered fetchers may not
  honour robots rules by their operators' own statements;
  naming them states intent and costs nothing.
  `FacebookExternalHit` is deliberately unnamed so link
  previews keep exactly today's `*` behaviour.
- **Training crawlers refused everything** (`Disallow: /`):
  `GPTBot`, `ClaudeBot`, `Google-Extended`,
  `Applebot-Extended`, `CCBot` (Common Crawl's open corpus,
  reused for training), `Meta-ExternalAgent`. Rationale: our
  copy and imagery are the shop window, not free training
  stock, and every operator documents training refusal as
  independent of answer visibility — ChatGPT/Claude/Perplexity/
  Meta AI citation, Google Search + AI Overviews and Siri are
  unaffected. `Google-Extended`/`Applebot-Extended` are
  control tokens, not crawlers. This is our decision, stated
  here so Shady can flip it in one edit if he ever wants the
  opposite. Not named, deliberately: `Bytespider` and
  `Amazonbot` (mixed/unverified purpose in the sources read;
  they keep `*` behaviour) — no bot name is ever invented.
- **Two crawlable-by-omission holes closed.** Robots only
  blocks what it lists: `/agent` (organizer agent approvals)
  was crawlable because no rule named it — now in
  `PRIVATE_PATHS`. Template samples `/templates/sample/<key>`
  were crawlable and indexable with one shared title, no
  description and no canonical/hreflang; they are shop
  windows for humans, not index-ready pages, so they are
  disallowed (`NON_INDEXED_PATHS`), out of sitemap/llms.txt,
  until their page gains unique metadata + canonical/hreflang
  — then they move into `PUBLIC_PATHS` in one edit. That page
  is another slice's file; named here as the follow-up.
- **`/llms.txt`** (llmstxt.org proposal): generated by
  `llmsTxt()` in the seo leaf, served static by
  `src/app/llms.txt/route.ts`, so links cannot drift from
  `PUBLIC_PATHS` (pinned: every URL public EN/AR, every public
  path listed, no private URL, no final-price/rating/client claim).
  Answer-first entity statement, who each door serves,
  truthful limits (EGP founding amounts on /pricing are not final-forever
  prices and nothing is locked today; no ratings/reviews/clients; MCP not publicly
  exposed; `/docs` is the API reference), EN links plus the
  Arabic `/ar/…` set. Honest status: it is a community
  proposal, not a standard; Google Search says it does not
  use it, no AI search engine documents reading it, and 2026
  log studies find most files never requested — coding agents
  pointed at it do read it. It grants/blocks nothing.
- **Sitemap honesty**: `priority`/`changeFrequency` removed
  (Google documents ignoring both; Bing likewise — maintaining
  invented values was randomness). Still no `lastModified`:
  Google uses it only when consistently verifiably accurate
  and we have no per-page significant-change source; a deploy
  date everywhere would be fake freshness. Hreflang alternates
  unchanged and reciprocal with the head.
- **Entity completeness**: `Organization` now carries the same
  truthful `description` as WebSite/WebApplication (it was the
  one node without). Still no `potentialAction` (no site
  search exists to describe), no `sameAs`/address/phone/price/
  rating — none exist.
- **IndexNow deliberately not implemented**: it only helps
  Bing-family engines (Google does not participate), needs a
  key file at the root, and its value is an automatic outbound
  ping on publish — which our no-automatic-sending constant
  forbids. The sitemap in robots.txt plus Bing Webmaster
  Tools submission is the manual equivalent; revisit only if
  Shady approves the ping as a named exception.

Sources read 2026-12-17 (operator documentation as reported
and cross-checked across independent 2026 guides): OpenAI
crawler docs (OAI-SearchBot/GPTBot/ChatGPT-User independence,
robots-may-not-apply for user fetches); Anthropic help centre
(ClaudeBot/Claude-SearchBot/Claude-User, honours robots);
Perplexity crawler docs (PerplexityBot follows robots,
Perplexity-User generally ignores it); Meta web-crawlers page
(Meta-WebIndexer citations vs Meta-ExternalAgent training vs
Meta-ExternalFetcher user fetches); Google/Apple control-token
docs (Google-Extended, Applebot-Extended); Common Crawl CCBot
opt-out; llmstxt.org proposal + Ahrefs May 2026 request study
+ Google's generative-AI search guide (llms.txt not used);
indexnow.org protocol + participant list (no Google); Google
sitemap documentation (priority/changefreq ignored, lastmod
only when verifiably accurate); RFC 9309 group semantics.
