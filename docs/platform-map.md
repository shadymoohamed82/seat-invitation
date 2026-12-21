# Platform map — who goes where, and what to do next

Fixed 2026-12-17 after Shady entered the platform and could not tell
who goes where, what he was supposed to do, or what the words on the
doors and the "worlds" talk meant. That confusion was ours: we built
many correct parts before fixing one map of the whole, so each part
worked alone and the whole read as random. This document is the map.
The code form is `src/lib/platform-map.ts`; the test
`tests/platform-map.test.ts` fails if a page exists that is not on
this map, or sits in two places.

## The map in plain words

Three doors, named by **who you are** — never by our internal words
("worlds", "personas", "doors" are our vocabulary, not the visitor's):

1. **I am organising an occasion / أنا بنظّم مناسبة** — create the
   occasion, invite people, watch replies. Everything an organiser
   touches lives here: ready-made invitations, my occasions, creating,
   one occasion (guests and replies, settings, report, repeat, halls,
   helpers), help, pricing, privacy, developer docs.
2. **I am a guest / أنا ضيف** — you received a link; open it, reply,
   keep your entry card. No account, no price, ever. Lost-link
   recovery lives here.
3. **I am on the door / أنا على الباب** — welcome guests in by scan or
   name, offline. Opens only from the door link the organiser gives.

The operator surface (`/operator`) is ours alone. It is never a door,
never listed, never explained to visitors.

Every page route belongs to exactly one door. Deep pages (one
occasion's guests, a guest's own invitation, the door screen) are
reached from inside their door, not from a wall of links on the
public map — the public map lists only the starting places.

## Rules every screen follows

- **Where am I?** The frame and breadcrumb answer it the same way
  everywhere: door first, then the page; the current page is marked
  and never links to itself.
- **What do I do next?** One clear next step per screen (Waheed:
  one distinct element, one next step, choice diet).
- **Who is this for?** If a screen cannot say in one plain line, in
  both languages, it does not ship. The map carries that line for
  every destination.
- **No orphan pages, no double homes.** A new page is added to the
  map in the same change that creates it, or the test fails.
- **Guest and door never see price, lock, or registration.** Their
  copy on the map is test-pinned free of price words.
- **The mascot assistant is always present and draggable** (the
  small nameless teddy): help is one tap away on every surface,
  he can be moved aside, and he never covers the one clear next
  step or blocks the door lane. Vision: `docs/platform-vision.md`.

## What we learned from successful platforms (study, never copy)

- **GitHub / Primer** — navigation exists to help users understand
  where they are and where they can go next; minimise the number of
  navigational elements while keeping the essential ones; breadcrumbs
  reflect the information architecture of every page; a child page
  always has a clear way back to its parent; the global menu holds
  frequently visited areas and the logo always returns home.
  https://primer.style/product/ui-patterns/navigation/
  https://blog.github.com/news-insights/product-news/exploring-github-with-the-redesigned-navigation-now-in-public-beta/
- **Microsoft Fluent 2** — breadcrumbs are secondary navigation: they
  provide wayfinding and fast access to higher levels, and are never
  used alone; always combine with top or sidebar navigation. The
  current item is visually indicated, non-interactive, and carries
  `aria-current`; the trail lives in a labelled `nav` landmark.
  https://fluent2.microsoft.design/components/web/react/core/breadcrumb/usage
- **Azure portal** — a huge product stays navigable because the frame
  never changes: portal menu and page header are global elements on
  every page, the breadcrumb moves you back a level without losing
  context, global search finds anything by name, and every resource
  repeats the same section structure so learning one page teaches the
  rest. Our version: one frame, one breadcrumb rule, ⌘K search for
  the organiser, and every occasion repeating the same sections.
  https://learn.microsoft.com/en-us/training/modules/tour-azure-portal/
  https://azure.microsoft.com/en-us/blog/azure-user-experience-improvements/

What we deliberately did **not** take: Azure's blade stacking (it is
a known source of confusion for newcomers, and our guests arrive on
phones from a WhatsApp link), GitHub's dense global menu (our
visitors are couples and guests, not developers), and any of their
visual identity — the Arch identity stays ours.

## Sequential merge note

This slice owns only: `src/lib/platform-map.ts`,
`src/components/trust/PlatformMap.tsx`, `src/app/help/page.tsx`,
`tests/platform-map.test.ts`, and this document. It does not touch
the landing, home, or event surfaces owned by the comprehension
slice, nor any maturity-slice files. Merge order: comprehension and
maturity first or this first — the file sets are disjoint, so either
order is clean; if the comprehension slice renames a destination,
update the label here and in the map in the same change.
