# Entry, navigation and information architecture (UX-A)

Shady's complaint, binding: entering the platform, a person does not
understand what it offers, where to start, or who goes where; the
doors/worlds words confuse; the first page feels strange; the demo is
unexplained. Prior slices already landed the platform-map three plain
doors on `/help`, the comprehension landing story, and the judged
landing (classification + five-step arc + demo explained). This round
audited what remained and implemented the fixes below — it does not
redo those slices.

## Diagnosis (remaining confusion found in code)

1. **Three competing starts.** The canonical map listed, for the
   organiser, "Start here" (`/`), ready-made invitations
   (`/templates`), "Create a new occasion" (`/events/new`) and
   "My occasions" (`/home`) as equals, plus a Help link shown on the
   help page itself. A stranger cannot tell which one is *the* start.
2. **A dead door.** The door-team door on `/help` listed no link at
   all (both destinations `listed: false`) — a heading, a sentence,
   nowhere to tap. The guest door listed only recovery.
3. **Simple occasions buried.** The landing's four doors are
   weddings / halls / conferences / companies. A birthday, henna or
   graduation host found no door that fit, and their occasions sat
   collapsed after the demo, the organiser band and the journey.
4. **Fake affordance.** The five arc beats were card pills that read
   as tappable navigation and went nowhere.
5. **Signed-out `/home` sold the business first.** Its division nav
   offered organiser tools, halls and templates as equal divisions
   beside start and sign-in; those sections were shells saying
   "sign in". The sample was offered ("See a sample evening") with no
   explanation of what it is.
6. **Empty states without a next step.** Signed-in with no occasions:
   a card saying so, no action inside it. "Ready-made templates" was
   a title and a link with no purpose line.
7. **Where-am-I existed but was never shown.** `breadcrumbForPath`
   was implemented and tested, and rendered by no page. Help also
   re-told, in two sections under the map, exactly what the map had
   just said (starting, lost guest), and its footer linked to itself.
8. **Terminology drift** (named, partly leftover): "My events" /
   "My occasions", "Templates" / "Ready-made invitations" /
   "Ready-made templates" name the same places differently across
   landing, home and map. Owned surfaces now say occasions /
   ready-made invitations in their local copy; dict-owned labels are
   a leftover (below), because dicts are at their cap.

## Research accounting (study, never copy)

Brief web research, 2026-12-17, entry patterns only:

- **Partiful** — one loud create action on the homepage; guests need
  no app/account, just the link; the event page is the single place
  for details and updates. *Transfers:* one unmistakable start per
  kind of person; guest link needs nothing. *Does not transfer:*
  casual-party voice and social graph (mutuals, explore) — our
  occasions are private, formal and formal-adjacent, and discovery
  of strangers' events is not our product.
- **Luma** — homepage is two entry points (create your first event /
  discover), create is a short essential-details form, advanced
  management appears after creation. *Transfers:* create-vs-return
  split; progressive disclosure of professional tools until after
  the simple start. *Does not transfer:* public discover/calendar
  community model and ticketing-first framing; our guests arrive by
  invitation, not browsing.
- **Paperless Post** — entry is by occasion category, then browse
  designs, then customise; category choice comes before account
  pressure. *Transfers:* occasion-first choice (our persona doors +
  more-occasions row), design/sample before commitment.
  *Does not transfer:* design-catalogue-as-product (thousands of
  cards, coins, sending service) — we are the whole occasion
  (replies, hall, door, report), not stationery, and we never send
  automatically.

Honest accounting: the research confirmed the shape (one start,
occasion-first, disclose professional depth later) rather than
supplying a new idea; the concrete defects above came from auditing
our own code. No layout, copy or identity was taken from any of them.

## IA map (after this round)

One primary start per kind of person, enforced on the canonical map
(`src/lib/platform-map.ts`, `primary` flag, exactly one per door):

| Who | Primary start | Quiet alternatives |
|---|---|---|
| I am organising an occasion | Ready-made invitations (`/templates`) — pick your occasion | My occasions (`/home`, returning), What fits my occasion? (`/solutions`, unsure) |
| I am a guest | Lost your invitation link? (`/invite/recover`) | — (the invitation itself opens from its link) |
| I am on the door | The door screen (`/door`) | — (an organiser-given door link replaces it) |

Landing order (unchanged, pinned): what it is (masthead + arc as
plain journey text) → who row (returning organiser / lost guest /
door team) → occasion choice (four doors + quiet
more-occasions/not-sure row) → sample explained, then shown →
organiser band (the one gold) → how starting works → more occasions
(collapsed, anchor target of the choice-point row) → season → footer.

`/help`: where-am-I breadcrumb → the map (primary start marked per
door, current page never self-linked) → cost principle → password →
refunds → developers. The duplicated start/guest sections are gone.

`/home` signed out: start (new occasion, sample explained beneath)
or sign in — nav names only those two; how-it-works; professional
preview (organiser tools, halls, templates) behind one collapsed
disclosure. Signed in: one gold new-occasion action, needs-you,
occasions; empty state carries its own start; ready-made invitations
say what they are for. Simple vs professional stays persona-true:
nothing professional is forced on a couple/family account.

Waheed check: emotion first (masthead/arch unchanged), 60-30-10
(accent only on the primary-start marker and the one gold), one
distinct element + one next step per screen (doors on landing,
primary start per door on help, start/sign-in on signed-out home),
choice diet (listed destinations cut from six to three for the
organiser; signed-out nav from five to two).

## Merge order

Base `3f4b189` + SaaS package first, then this UX-A package. The
package is disjoint from the SaaS package files (no shared paths),
so sequential application is clean in either order; if CI340's fix
touches `src/app/page.tsx` or `src/app/home/page.tsx`, apply it
before UX-A and re-run `tests/ux-entry-ia.test.ts`.

## Leftovers (named, not touched)

- Dict-owned label drift ("My events" vs "My occasions",
  "Templates" vs "Ready-made invitations") — needs a dict-cap
  decision, not another local copy.
- Demo is still explained in three stacked lines on the landing
  (dict lines pinned by earlier tests); consolidating to one needs
  those pins updated stronger in the same round.
- `/privacy` footer still self-links (TrustShell now supports
  `currentPath`; the privacy page is outside UX-A ownership).
- Breadcrumb is rendered on `/help` only; event/guest/door pages
  are other slices' surfaces.
- Verdict: FIX-closer, not PASS. Shady's eyes and phone are the PASS.

## Shape S1 — nav spine (2026-12-18)

Shady approved the two-entrance direction + shape transformation;
S1 is the signed-in spine from the shape plan (§4.2). The old
wayfinding row (My events / Templates / New event / Help) is
replaced everywhere the host header mounts — and on `/studio`,
which previously had no header at all — by one spine in persona
words: **Today · My occasions (My events for business) · Create ·
Places & people (business only) · More**. On phones it is the
same fixed bottom bar; menus open upward from it.

- **Create** (the one gold next step) holds Invitation studio,
  New occasion/event, and Starting designs — templates leaves
  the top nav and lives inside Create as starting looks.
- **Places & people** (My halls / Your team / My templates)
  exists only in the business variant; a couple's spine has no
  ghost tab. The variant follows the home persona derivation;
  team/hall-builder pages declare business explicitly.
- **More** holds Prepared for you (the one assistant +
  automation room, S6), Integrations (Settings developer
  corner), Your profile, Help, Privacy. Studio and the room
  are two taps from anywhere; before S1 each had exactly one
  inbound link in the whole tree (orphan audit, shape S0).
- Where-am-I: the active spine destination is lit with
  `aria-current` (route + `#events` hash on `/home`); inside one
  event the event menu owns wayfinding and no spine item lights.
- Guest, door and check-in surfaces never mount the spine.
- Model + copy: `src/components/nav-spine-model.ts` (pure,
  reachability + active mapping unit-tested); rendering:
  `src/components/NavSpine.tsx`. New spine words are local
  EN/AR copy (dictionaries at cap, agent-copy precedent),
  language purity pinned by `tests/shape-s1-nav-spine.test.ts`.
- NOT done in S1 (later shape slices): gallery choice diet
  (S3), Studio step rhythm (S4),
  Today-home reshaping (S5 — Today currently lands on `/home`
  as it is), Prepared-for-you room unification (S6).

## Shape S2 — landing subtraction (2026-12-18)

Shady approved the two-entrance public shape. The landing is
now: slim header (brand, quiet guest/door utilities, theme/
language) -> one promise + one gold step (Make yours, into
the Studio with your own names) beside the one distinct
element, the working sample invitation artefact -> two
entrances only (Invitations: wedding/engagement/birthday/
graduation, emotion-first, confirmation-only named as
complete; Organizing: companies, conference organisers and
hall owners, proof-first with the live sample as organiser,
no wedding imagery) -> trust row (three verifiable facts) ->
footer (utilities, help, privacy, solutions). Platform arc,
stacked doors, persona/occasion walls, agent band, organiser
band, self-serve journey and season edition left the landing;
the agent story lives inside where the agent works. SEO/AEO
alternates unchanged. Pinned by `tests/shape-s2-landing.test.ts`.
NOT done in S2: gallery choice diet (S3), Studio step rhythm (S4).

## Shape S3 — gallery choice diet (2026-12-18)

Public gallery `/templates` = launch-4 worlds only (wedding,
engagement, birthday, graduation), one working sample card per
occasion (one direction first view). Removed from the gallery:
persona chips, TemplateFinder, masterpieces/organizing/quiet
family shelves, halls entry on the public wall, edition ribbon,
cross-persona switch, solutions wall. One quiet foot: Studio,
Organizing entrance (`/home`), help/privacy. Professional
starters (annual dinner, conference, standing reception) remain
behind the Organizing entrance and in the Create picker
(`/api/templates` unchanged); katb-kitab/henna/baby starters
unchanged in Create, not sold publicly. Legacy `?persona=`
links resolve: weddings = launch-4 shelf in the couple world;
conferences/companies = own starter only; halls = halls entry
only. Single source `galleryKeysForPersona` in
`src/lib/shared/reimagine.ts` makes persona soup impossible by
construction. Pinned by `tests/shape-s3-gallery.test.ts`.
NOT done in S3: Studio step rhythm (S4), Today home (S5).

## Shape S4 — Studio as Create heart (2026-12-19)

Studio `/studio` step rhythm: 1 Occasion → 2 Names → 3 Look →
4 Details → 5 Share, numbered sections with the guide as the
one-next-step bar. A true newcomer (no local draft) starts with
three questions, one per screen — occasion, names, date/place
(skippable) — in plain EN/AR; answers land in the real Studio
draft, never a sandbox, and the guest preview (names hero) is
sticky on desktop and one tap away on a phone. Look shows three
named design directions with the host's own names first; the
Winter Arch edition is behind "more looks". Share states the
defaults as chips derived from the creation body (no hall, no
meals, guests simply confirm; link/reply chips flip one dial
each) — no silent defaults, hall/meals/door opt-ins named for
Settings. Hand-touched look/settings survive re-picking the
occasion; only an untouched suggestion follows the new world.
Draft stays local-only and is claimed on signup through the
existing creation path; sharing stays manual. No canvas, no
generated imagery. Pinned by `tests/shape-s4-studio.test.ts`.
NOT done in S4: Today home (S5), Prepared-for-you room (S6),
couple hub connection (S7).

## Shape S5 — Today home (2026-12-19)

Signed-in `/home` is Today: the hero is tonight/next occasion
(name, date/venue, confirmed-of-invited), what-needs-you people
count, and prepared-and-waiting (reminders/approvals) named only
when something truly waits — one gold next step ranked approvals
> prepared > non-responders > deadline > open next > create
(`src/app/home/today-model.ts`, counts reconciled: a deadline is
a date, never people; prepared is a read-only count, no sweep on
home load, nothing sent). Needs list under the hero, then My
occasions/My events, then the rooms below occasions (business
tools, saved templates `#home-templates`, halls `#my-halls` —
spine anchors unchanged). The ready-made catalogue left home for
Create (starting designs); a couple with no saved templates sees
no ghost shell. Title is Today for both variants; persona words
live in the subline and rooms. Signed-out `/home` is start +
sign-in + sample explained: the self-serve journey and the
halls/templates shells left (second landing), professional tools
stay one collapsed preview carrying every legacy anchor
(#clients #calendar #team #repeat #my-halls #home-templates) as
sign-in rows. Pinned by `tests/shape-s5-today.test.ts`.
NOT done in S5: Prepared-for-you room unification (S6), couple
hub (S7), dashboard places (S8).

## Shape S6 — Prepared-for-you room (2026-12-19)

Agent proposals and automation reminders are one room,
`/prepared`, in three calm zones: **Waiting for you** (exact-
change approvals + runs pending approval + open prepared
drafts/tasks), **Watching** (ask the assistant to prepare,
reminder rules with pause as kill switch, create, check now),
**Done** (closed prepared items, run history, checks/
analytics). The nameless teddy hosts; nothing sends, publishes
or deletes — every exact change waits for the organizer's
decision, drafts wait to be sent personally. Webhooks moved to
**Settings → Integrations** (`/settings/integrations`), the
developer corner, same API/actions/delivery unchanged. Legacy
`/agent`, `/agent/approvals`, `/automation` redirect into the
room; nav/Today/mascot/entry links point at the room directly.
Pinned by `tests/shape-s6-prepared-room.test.ts`.
NOT done in S6: couple hub (S7), dashboard places (S8).

## Shape S7 — Couple hub (2026-12-19)

A confirmation occasion's dashboard (wedding, engagement,
katb-kitab, henna, birthday, graduation — label picks vocabulary,
capability follows data) opens with one connected hub:
**Invitation · Guests & replies · Hall & seats (only when a hall
is on; look-only words when seating is off) · Share · Prepared
for you**. Off features are absent, never greyed ghosts; QR/door
words appear only when door_mode data says qr. Names/date/place
are the one distinct element; the one gold next step is **See it
as your guests** — `/events/[id]/guest-view`, the real ceremony
(seal tap, photos/programme/music, hall moment when on) with the
couple's own names, sample-labelled, reply inert, nothing
recorded (no open beacon, no register), companion absent, works
in private/closed link modes. Inline name/date edit in the hub
writes through the dashboard's existing settings patch; place
edits in Settings (shared venue entity). One source: hub counts
are the polled stats (RSVP replies are the catering/hall
numbers, no re-entry) and the share card uses the same
`sharePreview` builder as the general link's chat (OG) preview,
so one edit updates invitation, preview and guest view together.
Company/conference dashboards unchanged (S8 places). Pinned by
`tests/shape-s7-couple-hub.test.ts`.
NOT done in S7: dashboard places (S8), visual consolidation (S9).

## Shape S8 — Dashboard places (2026-12-19)

The event dashboard is five real panelled places — **Overview ·
Guests · Hall · Door · Share** — one visible at a time
(`#place-<id>`; legacy anchors `#dashboard-*`, `#links`, `#vip`,
`#non-responders`, `#meals`, `#print-*` land in their place).
**Share replaces the Templates/Print menu labels** (templates and
printing are sections inside Share). The host menu derives from
the places leaf (`dashboardPlaces.ts`, single source): bottom bar
= exactly the visible places, rail adds Settings/Duplicate/My
events, no More sheet, no scroll-spy. Off capabilities remove
their tab cleanly — no venue, no Hall; venue without tables, Hall
look-only; confirmation-only, **no Door anywhere** (bar, rail,
palette, header). Helpers relocate Door↔Overview so team access
is never stranded. Density diet: header pills are pages/actions
only, readiness/AI strip live in Overview, the S7 hub owns
name/date/place (header slim when hub shows), each place has a
purpose line, one distinct element and one gold next step (Door's
is the existing door lane; arrived/confirmed counts honest, no
invented badges). Pinned by `tests/shape-s8-dashboard-places.test.ts`.
NOT done in S8: visual consolidation (S9), newcomer help finish (S10).

## Shape S10 — newcomer help finish (2026-12-19)

Help is journeys, not docs: `/help#journeys` lists five
"I want to…" paths (make my invitation, send it, see who
replied, set up the door, reuse last time), each at most four
steps in the person's words, ending with one clear step onto
the real screen (`src/lib/help-journeys.ts` is the single
source; no invented routes). The generic getting-started
checklist is removed; the trust footer links the journeys.
Empty states teach by example with the action attached
(`TeachingEmptyState`): zero occasions shows names becoming a
working invitation with the sample beside it; zero guests
teaches send-to-one-person-first. One contextual teddy hint
at a time renders on organizer rooms only (home, prepared),
dismissible and never repeating once dismissed
(`src/lib/contextual-hints.ts`; per-device storage, no
tracking); guest, door and formal invitation surfaces have
no hint surface at all. ⌘K stays the returner's accelerator
(home + dashboard), now reaching Studio and the journeys from
home, with Arabic-aware filtering. A first visit still makes
a thing without opening help: landing gold → studio three
questions. Pinned by `tests/shape-s10-newcomer-help.test.ts`.
NOT done in S10: push/live verification (package order after
S4–S9), Shady's phone pass — verdict stays FIX-closer.

Crowding diet (2026-12-19): every surface keeps one distinct
element and one next step; a second heading, a repeated
explanation, duplicate anchor chips, a signed-out search over
nothing owned, a breadcrumb repeating the title, gold on every
label/card — each was measured in the DOM and removed, with
everything removed still reachable through the nav spine,
places, or the signed-in palette. Pinned by
`tests/crowding-diet.test.ts`.
