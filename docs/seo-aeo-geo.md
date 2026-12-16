# SEO / AEO / GEO — how search and AI answers find Seat Invitation

Base 22b9b94, slice agentic-c. One leaf builds every public signal:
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
  gallery.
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
- **No FAQ/HowTo markup**: no visible FAQ content exists to mark
  up, and markup must represent visible content.
- **No `llms.txt` / MCP changes**: disjoint agent/MCP slice owns
  those surfaces.
- **No price, rating, testimonial or profile claims** anywhere in
  metadata — market-stage truth, same rule as the landing proof
  frame.

## Verify after push

Fetch `/robots.txt` and `/sitemap.xml` live; view source on `/`
and `/?lang=ar` for canonical/hreflang/JSON-LD and Arabic
`<html lang="ar" dir="rtl">`; run Google's Rich Results Test
(expect WebSite/Organization detected, no software rich result —
that absence is the honest state until real reviews exist).
