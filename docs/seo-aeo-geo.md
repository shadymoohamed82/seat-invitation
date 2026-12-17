# SEO / AEO / GEO — how search and AI answers find Seat Invitation

Base 22b9b94, slice agentic-c; solution pages added agentic3-c
(base 38a8436); Egyptian local occasion pages added agentic5-c
(base 6dfccf9). One leaf builds every public signal:
`src/lib/shared/seo.ts` (canonical, hreflang, structured data),
consumed by the root layout, public-page metadata, `robots.ts`
and `sitemap.ts`, so the four can never drift apart.

## What exists now

- **Canonical + hreflang (EN/AR).** Language normally lives in a
  cookie on one URL per page, which search engines cannot map.
  Middleware therefore honours an explicit `?lang=en|ar` for that
  request only (presented to the renderer as the language cookie,
  no `Set-Cookie` written — a shared Arabic link never flips the
  visitor's saved language). English is the bare canonical URL,
  Arabic is `?lang=ar`, `x-default` is English. Every public page
  (`/`, `/help`, `/privacy`, `/templates`, `/docs`) declares a
  self-canonical in the served language plus the reciprocal
  EN/AR/x-default set, in both the head and the sitemap.
  Persona doors (`/templates?persona=…`) canonicalise to the one
  gallery. The solution pages (below) follow the same rule.
- **Structured data (JSON-LD).** The root layout emits one
  `@graph`: `WebSite` + `Organization` + `WebApplication`, with
  both brand names (served name + `alternateName`), the existing
  meta description, `inLanguage: [en, ar]` and the seal image.
  Nothing is invented: **no offers/price** (pricing is undecided),
  **no rating/review** (none exist — so no software rich result
  until real, visible reviews exist), no `sameAs` profiles, no
  address or contact. AEO/GEO answers can cite the entity, its
  two names and what it does, truthfully.
- **Robots.** `Googlebot`, `Bingbot` and `OAI-SearchBot` (ChatGPT
  search) are named explicitly beside `*`, so a future wildcard
  change cannot silently drop the site from search or AI answers.
  A named group replaces `*` for that crawler (RFC 9309), so each
  group repeats the full private disallow list (`/api/`,
  `/invite/`, `/door`, `/checkin`, `/events/`, `/home`,
  `/operator`, `/team`, `/halls`). Only the five public pages are
  allowed; guest/door/host surfaces stay unindexed even if a link
  is pasted somewhere public.
- **Sitemap.** The five public pages only, each with EN/AR/
  x-default alternates matching the head declarations.
- **Open Graph.** `og:type`, `og:site_name`, `og:locale` +
  `og:locale:alternate` (en_US / ar_EG) on the layout and public
  pages; seal image and Twitter card were already present.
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
  sitemap priority 0.8 per world, 0.7 for the index; robots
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
  in head and sitemap (priority 0.8 per occasion, 0.7 index),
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

- **Training crawlers** (GPTBot and kin) are not decided here:
  they fall under `*` (public pages only) until Shady chooses a
  training policy. Allowing OAI-SearchBot for ChatGPT search and
  disallowing GPTBot for training is a supported combination if
  he wants it — it is his call, not a default.
- **No HowTo markup**: the solution steps are visible, but
  HowTo rich results are retired for most sites; the steps stay
  plain semantic HTML an answer engine can read. FAQ markup
  exists only where a visible FAQ exists (the solution pages),
  verbatim.
- **No `llms.txt` / MCP changes**: disjoint agent/MCP slice owns
  those surfaces.
- **No price, rating, testimonial or profile claims** anywhere in
  metadata — market-stage truth, same rule as the landing proof
  frame.

## Verify after push

Fetch `/robots.txt` and `/sitemap.xml` live; view source on `/`,
`/solutions/weddings`, `/solutions/egypt/katb-kitab?lang=ar` and
`/solutions/weddings?lang=ar` for
canonical/hreflang/JSON-LD and Arabic
`<html lang="ar" dir="rtl">`; run Google's Rich Results Test
(expect WebSite/Organization and the solution FAQ/Breadcrumb
detected, no software rich result — that absence is the honest
state until real reviews exist).
