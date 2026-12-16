# Separate halls for men and women (E11)

One event, two halls — the Gulf/Egypt separated wedding shape.
Foundation + guest/door scoping slice; not a second event and not a
type flag. Capability branches on data only:
`events.hall_sections` NULL = one hall (every existing event,
unchanged); a validated two-entry JSON = separated halls.

## Persona research (study, never copy)

- Gulf weddings run two parallel celebrations: men's reception
  after Isha (greeting + dinner, ends earlier), women's later with
  the zaffa, running late. Each invitation carries only its hall's
  time, venue/gate and map; a combined card makes guests arrive at
  the wrong time and leaks the women's details.
  (Tamkeen360, Koroty, Palazzo Jeddah guide — separate-invitation
  etiquette guides, accessed 2026-12-16.)
- Hosts named differ per hall (fathers/elders for men, mothers for
  women) and Arabic wording is gendered (ندعوكن/تشريفكن for women);
  the women's invitation carries privacy notes (no photography,
  children policy) the men's does not.
- Two gates, two teams (women's gate staffed by women); each team
  admits only its hall's passes; each hall has its own live counter.
  Husband and wife hold separate links/codes.
- Egypt: the same shape as two halls/sections for conservative
  families (partitioned hall or two rooms), one occasion.

## Model (migration 043, additive)

- `events.hall_sections` JSON pair `men`/`women`, each: name EN/AR,
  reception time, entrance EN/AR, note EN/AR. Women's no-photography
  note prefilled in the defaults, host-editable.
- `guests.section_id`, `tables.section_id` (`men`|`women`|NULL unassigned; app-validated).
- Pure rules in `src/lib/shared/hall-sections.ts`: validation
  (exactly two halls, Arabic names in Arabic script), guest payload
  scoping, table filtering, door-lane decision, per-hall counts,
  public shape (names only — time/gate/note never ride a non-host
  payload).

## Behaviour

- Creation: opt-in checkbox (StepShape) or `hallSections` in
  POST /api/events; Settings: toggle + per-hall fields (current
  language edited, the other preserved) + guest/table assignment
  lists with per-hall arrived/confirmed counts.
- Guest: invite payload carries only their hall (time/gate/note)
  and its tables/seats; unassigned sees neither hall and is told to
  ask the host. Holding a seat in the other hall is refused
  (`WRONG_HALL`). General link: guest chooses their hall, or the
  host sends each hall its link (`?section=men|women` preselects).
- Door: the device declares its gate (lane picker, remembered per
  event); scan/manual/offline entries carry the lane; the server
  refuses the other hall's pass and unassigned guests by name.
- Moving a guest releases their seats in the other hall in the same
  transaction. Duplicate carries sections + guest halls.
- Constants: flags untouched/OFF, nothing sent automatically,
  EN/AR pure, guest/door see no price/lock.

## Named leftovers (next round)

- Per-hall host names / gendered invitation wording, per-hall map
  link and children policy as structured fields (today: note text).
- Dashboard guest-row hall badge + bulk assign; table assignment
  from the hall map editor (today: Settings lists).
- Door guest-list/search scoped to the lane (server refuses
  cross-hall check-in already; the list still shows both halls).
- Twin/3D per hall (two layouts), template snapshot carry,
  AI-editor awareness, walk-in hall choice at the door.
- Draft persistence of the creation toggle.
