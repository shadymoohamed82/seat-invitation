# Design resources — evaluated for Seat Invitation (2026-12-16)

Rule: study, never copy. A resource earns adoption only if it serves a persona
world, keeps EN/AR purity and RTL quality, costs nothing, and its licence is
clean for a commercial product. Inspiration galleries never ship assets.

## Adopted / already in product

- **Lucide** (lucide.dev) — already our icon system (`lucide-react`).
  ISC licence (Feather-derived icons MIT); commercial use free, keep the
  licence notice with copies. One icon family everywhere; stroke 1.8 in
  wayfinding. Do not mix a second icon set into the same surface.
- **Checklist Design** (checklist.design) — adopted as method, not assets:
  every new surface passes a written preflight (one next step, empty/error/
  loading states, 44px targets, RTL, dark, reduced motion) before code.
- **Component Gallery** (component.gallery) — reference for component
  anatomy/naming when building our own; no code or design copied.

## Study-only (inspiration, never assets)

- **Mobbin, Recent Design, Spotted in Prod, Deck Gallery, Cosmos,
  Refs.video, 60fps Design, One Design** — pattern/motion research for how
  premium products solve a surface. Screenshots are other products' work:
  learn the principle, build our own Arch-in-the-Night version.
- **UI Skills, Libraries.dev, Playgrnd Tools, Voyager** — discovery only.
  Anything found there still needs licence + fit + maintenance checks
  before adoption, per standing orders.

## Licence-checked, not adopted (with reason)

- **Hugeicons** — free Stroke Rounded set is MIT (commercial OK, keep
  notice); Pro is paid with its own licence. Good set, but mixing it with
  Lucide breaks icon consistency. Revisit only if we ever replace Lucide
  wholesale.
- **Iconsax** — free licence is proprietary: commercial use in a final
  product is allowed, but redistribution is forbidden and attribution is
  required inside digital products/templates. That friction plus a second
  icon family = not adopted.
- **Fontshare** — free for commercial use under the ITF Free Font Licence
  (some families SIL OFL), but the catalogue is Latin-only: no Arabic.
  ITF terms also forbid modifying/subsetting and redistributing files.
  Our EN/AR pairing needs Arabic-first quality, so no adoption; current
  fonts stay.
- **Backgrounds Supply / Gradient Lab / freebies** — free backgrounds and
  Gradient Lab exports are licensed for personal and commercial use, no
  attribution, no resale/redistribution as standalone files; full pack is
  paid ($49). Generic gradient walls would dilute the Arch identity, so
  we keep our own CSS/SVG atmosphere. The technique (layered light, grain)
  is fair to study.
- **ASCII Magic, Isocons** — novelty styles that fight the calm premium
  wedding/organizer worlds. No product fit.
- **Jitter, Shots.so, Shotbase** — motion/mockup marketing tools. Useful
  later for launch assets, not in the product; check export licences then.
- **Midjourney, Lummi AI** — paid / AI imagery. No paid services rule, and
  AI imagery provenance must stay documented (see imagery-licences.md).
  Our own generated imagery pipeline already covers this.

## Honest accounting

What actually helps: Lucide (already shipped), Checklist Design's preflight
habit, Component Gallery + Mobbin/Recent/60fps as study references.
What does not: a second icon set, Latin-only fonts, generic gradient packs,
novelty ASCII/isometric styles, and paid AI imagery. The list is a good
bookmark folder; only a small part belongs in the product.
