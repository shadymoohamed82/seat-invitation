# UX-C — Event sections connected (guests / halls / seating / door / teams)

Base head `3f4b189` + SaaS package tree. Verdict: **FIX-closer, not PASS**
(Shady's eyes/phone remain the pass; no live verification in this slice).

## Audit — what already worked (not redone)

- Dashboard division: five labelled groups (Tonight · Guests & replies ·
  Seating · Share & print · Access & setup), need badges in plain words,
  calm groups collapsed, nothing urgent hidden, seating group absent
  entirely when seating is off (no ghost section, no menu destination).
- Counters in plain words with units; exception inbox with actions in
  place; door setup checklist persona-gated (simple confirmation gets a
  calm note + Settings opt-in, never a PIN/door-team nag); door page
  what/how lines per lane; team page empty states; bare `/halls`
  redirecting to the organizer home; unified dashboard
  loading/error/deleted/gate states (`DashboardStates.tsx`).
- Guests page: import → review → list, empty state with mascot, filter
  empty state distinct from no-guests.

## Gaps found and fixed in this slice

1. **Sections were islands.** Nothing connected add guests → share the
   invitation → replies → seat → door, and a fresh event's inbox read
   "All calm — nothing needs you" while nothing had been shared.
   → `eventReadiness.ts` (pure leaf) + `EventReadiness.tsx` strip above
   the groups: one gold next step, each step linking to the section or
   page that does it, counts in plain words.
   - Persona-true: a step exists only for an opted-in capability. A
     confirmation-only wedding sees **share + replies only** — never
     nagged about named guests, hall, seating or door. The guests step
     appears only for private-link events; seating only with seating;
     door only when not the simple-confirmation shape (same gate as the
     door checklist).
   - Honest done: share is done only on a real signal (link sent by the
     host, link opened, general link opened, or a reply arrived). The
     door is never claimed done before a real check-in — door-link
     creation is not in the dashboard payload, so it stays "prepare".
   - Sample guests never count; strip hidden on the demo and once the
     night starts (during/after the inbox and numbers lead).
2. **Group headings did not say what the section does.** "Access &
   setup" gave a stranger no reason to open or skip it.
   → One plain purpose line under every group heading, visible even
   collapsed (`purposeEn`/`purposeAr` in `dashboardGroups.ts`,
   component-local bilingual copy, EN/AR purity pinned).
3. **Guests page did not say where it sits in the journey** — after
   adding guests, where do invitations go out, where do replies land?
   → State-aware journey card in `GuestManager.tsx`: empty list points
   add → share → replies land here; with guests it points to sharing /
   reminding. The lone duplicate back-link paragraph folded into it
   (breadcrumb + journey links remain).

## States / mobile / dark / RTL

- Strip stacks on mobile, steps are ≥44px targets, one gold only.
- Colours from chrome variables (dark-safe); logical padding (`ps-`),
  RTL arrow flip on the guests journey row; Arabic copy is Arabic-only,
  English copy English-only (pinned).
- No new fetch, no automatic sending (sharing stays the host's tap in
  Share & print), no price/lock/jargon, flags untouched, tenant
  isolation / permissions / QR / offline behaviour untouched.

## NOT done (named, not hidden)

- Door step cannot show "door link created / scan tested" — that state
  is not in the dashboard payload; adding it needs an API change owned
  elsewhere. Until then the step is honestly "prepare", done only at
  first real check-in.
- Readiness does not cover hall-view-only events as its own step (hall
  chosen, no seating): the invitation shows the hall; no host verb is
  missing, so no step was invented.
- Team/workspace readiness (invite team before the night) is not a
  dashboard step — team lives on its own page behind its flag.
- No live/browser verification in this slice; visual pass is Shady's.
