# Platform judgement — pages, places, shapes (2026-12-17)

Shady asked us to judge ourselves: his direction may be wrong, the
first page feels strange, the demo and the use are unclear, and we
must show we are everything — organised, not random, not ugly.
This is that judgement, with evidence. Fixes in our owned files
landed with it; the rest is named with its owner slice. Verdict:
**FIX-closer, not PASS** — Shady's eyes/phone are the PASS.

## Research accounting (study, never copy)

Helped: SaaS/event-platform landing practice (five-second test —
what / who / next before scroll; headline names the category in
plain words, subhead says how; show the real product, not an
illustration; one primary action, quieter secondaries; feature
breadth as a few jobs in journey order, not a wall). Event
platforms that read clearly state the whole arc up front
(invitations → replies → seating → door → report) in one line.
Waheed: emotion before features, one distinct element, choice
diet, measured accent. Primer/Fluent/Azure (via platform-map):
wayfinding by who-you-are, breadcrumbs, no orphan pages.
Did not help / not taken: testimonial/logo proof bars (we have no
real clients to show — inventing them is banned), pricing-led
heroes (founding amounts live on /pricing, never the hero), ticket-sales framing (our guest is
invited, not shopping), clothing e-commerce patterns.

## What was wrong on the landing (evidence → fix)

1. **Wrong shape of "what".** Tagline + sub sold invitation+seat
   only; editor, halls/twin, door, organiser home and report were
   invisible until deep scroll. A stranger could not say we are
   an event platform. → Category line + five-beat arc
   (Invitation & editor → Guest replies → Hall & seating → Door
   welcome → Organiser home & report) under the masthead, with
   "use the parts you need, nothing forced" (persona-true).
2. **Two competing "who" systems.** Platform map says three plain
   doors (organising / guest / door); landing showed four persona
   worlds plus a lone returning link, and buried guest/door in
   the footer. → Who-row at the top (returning organiser · lost
   invitation · door team, each once, footer duplicates removed)
   and the persona choice framed as "I am organising an
   occasion" — four worlds inside one door.
3. **Demo unexplained.** "Live sample" never said sample of what,
   that nobody real is invited, or which CTA is for whom; usage
   instructions sat inside the invitation artefact itself. →
   Plain explanation before the frame (sample company dinner,
   try as guest or as organiser, resets daily); instructions
   moved outside the artefact; trust row kept honest.
4. **Season interrupting the story.** Christmas sat between
   how-it-works and the occasions still being chosen. → Season
   closes the page, after occasions, before the footer.
5. **Detail in the wrong place.** Link-lifetime bullets (keepsake
   / year / 30 days) lectured a stranger before they started. →
   Landing journey drops them (`showLifetime={false}`); /home and
   settings keep them where they decide something.
6. **Kept, judged:** exactly one gold CTA (organiser band). The
   stranger's next step is the persona choice itself; a second
   gold "start" would compete with it (Waheed one distinct
   element). If Shady's eyes disagree, the alternative is named
   below — it is a decision, not a defect we hid.
7. **Not claimed:** the assistant/agent is not named on the
   landing while its flag is OFF — advertising a capability a
   visitor cannot use would be a fake promise. It joins the arc
   when its operating requirements are verified.

## Every route, judged (31 page routes vs platform-map)

| Route | Judgement | Owner |
|---|---|---|
| `/` | Fixed above: what/who/demo/order | this slice |
| `/templates`, `/templates/sample/[key]` | Right: the real choice + see-as-guest; persona doors land here | templates slice |
| `/solutions`, `/solutions/[slug]`, `/solutions/egypt[/occasion]` | Duplicate entry to the same choice as templates; justified for search/discovery, kept footer-quiet, never a rival door | seo slice |
| `/home`, `/home/profile` | Right: account home; profile deep-only, correct | home slice |
| `/events/new` | Right: creation inside organising door | events slice |
| `/events`, `/halls`, `/invite`, `/checkin` | Duplicate addresses (legacy redirects to `/home`, `/home`, `/invite/recover`, `/door`); keep for bookmarks, never listed or linked | platform-map |
| `/events/[id]` + `guests`/`settings`/`report`/`duplicate` | Right shape: one occasion, same sections every time | event slice |
| `/events/[id]/open` | Legacy management-link entry; contradicts account-based access as a standing path — must stay explicit, time-bound migration only | auth slice |
| `/halls/new`, `/team`, `/agent/approvals` | Deep-only (`href: null` on map); orphan risk if /home stops linking them — home slice to keep one visible entry each | home slice |
| `/help`, `/privacy` | Right: plain answers + map; data promise | help slice |
| `/docs` | Developer audience inside the organiser door; unlisted is correct, never promote to visitors | docs slice |
| `/invite/[token]`, `/invite/general/[eventId]`, `/invite/recover` | Right: guest door, no account/price, recovery named plainly | guest slice |
| `/door` | Right: door-team only, from organiser's link | door slice |
| `/operator` | Ours alone, never listed — correct | operator |

Named wrong-place we could not fix from owned files: the
**Halls & Parties persona door lands on `/templates?persona=halls`**
— a hall owner is sent to invitation templates instead of their
halls/account home (`src/lib/shared/persona-front-door.ts`, not
owned here). Recommend halls door → `/home` halls entry once that
surface is ready; templates slice owns the call.

## NOT done

- No live visual check (no browser in this slice): arc chips,
  who-row and demo copy need Shady's phone pass, EN+AR.
- Gold-CTA destination unchanged (see 6); halls-door destination
  named above, not changed; agent not advertised while flag OFF.
- No dict edits (at cap): new copy is local EN/AR in page.tsx /
  PersonaCards.tsx, platform-map pattern.
