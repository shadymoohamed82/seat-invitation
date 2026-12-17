# Worlds forgotten details — Excel, halls, twin (2026-12-17)

Judged ourselves, per Shady's direction: research first, then the real
journeys in code. Verdict stays **FIX-closer, not PASS** — his eyes and
phone are the PASS. Nothing here sends anything automatically; guest
and door surfaces gain no price, lock or registration.

## Research accounting (study, never copy)

- Guest-list import specialists (MyGuestWork, Eventor guides): bring
  the file as it is; match columns by header with loose aliases;
  unmapped columns ignored; duplicates decided by the host before
  saving; a template with every supported column is offered.
  Adopted: header mapping + aliases + ignore-unmapped. Not adopted:
  a mapping-preview UI (our review screen already shows parsed rows;
  a second mapping screen is choice-diet clutter until a real host
  file defeats the aliases) and mandatory first/last split (our name
  is one field; forcing a split is their model, not ours).
- Arabic CSV in Excel: without a UTF-8 BOM, Excel on Windows opens
  the export as a legacy code page and Arabic names are mojibake;
  Microsoft's own guidance is BOM or a manual import wizard. Adopted:
  BOM. This also closes the contradiction where `docs/openapi.json`
  already promised "UTF-8 with BOM" while the code emitted none and a
  pin test asserted none — the pin now asserts the BOM and the Arabic
  name surviving.
- Venue/seating planners (SeatPlan, Floordone): capacity is derived
  from the drawn plan, exports come from the live chart, table-by-table
  manifests for crew, 3D built from the same tables as 2D. Already
  true here (`layoutCapacity`, one twin truth); adopted as the audit
  bar, nothing copied. Not adopted: CAD import, metre-scale measuring,
  multiplayer editing — no persona here asked, and each is a product
  of its own.

## Excel import — what was wrong, what changed

Was: columns read **by position only** (1=name, 2=seats, rest
phone-or-group), header row recognised only as a lone `Name`/`الاسم`
in column 1. Real files broke silently:

- A family wedding sheet `رقم الهاتف | الاسم | عدد الأفراد | المجموعة`
  imported phone numbers as guest names.
- A company/conference sheet `First | Last | Email | Company | Seats`
  imported first names only, with the email address as the "group".
- A title row above the header became a guest.
- Meal/hall/note columns folded into the group label.
- A row with a phone but no name vanished with no warning — against
  the parser's own never-silently-drop law.
- The same phone under two spellings of a name warned nobody.

Now (`src/lib/shared/parse-guest-list.ts`): the header row is found
within the first five rows (title rows skipped), columns map by
English **and Arabic** header aliases in any order (name, first+last,
seats, phone, group, company→group), known-but-unused columns
(email/meal/hall/note/status/table/title) are ignored instead of
polluting the group, nameless data rows return a warning row, and
duplicate **phone** warns like duplicate name (Egyptian +20/0 forms
recognised as the same number). Headerless sheets keep the exact old
positional reading. Bounds unchanged (5 MiB / 10k rows / 16 cols /
500 chars, vendored SheetJS 0.20.3).

Paste list: `Sara Ali +1` now means a party of two (it used to make
"+1" her group). `+2 | Family` is three, group kept.

## Excel export — what was wrong, what changed

Was: no BOM (Arabic mojibake in Excel — see research above), and a
separated-halls event exported no hall at all, so the door/catering
sheet could not say which hall a guest belongs to.
Now (`src/features/guests/guest-csv.ts`): BOM first, and a trailing
`Hall` column **only** when separated halls are on (unassigned stays
blank, never guessed); one-hall exports keep the exact old columns.

## Halls + twin — what was wrong, what changed

- **Photo↔twin wipe broke in Arabic.** The divider is logical
  (`insetInlineStart`) but `clip-path` is physical, so in RTL the
  photo edge and the divider walked away from each other — the host
  comparing their hall photo against the twin in Arabic was judging
  a misaligned wipe. Clip now mirrors in RTL
  (`src/components/hall-twin/PhotoTwinCompare.tsx`).
- **Separate-hall counts were a bare `2/10`** — exactly the
  unexplained counter Shady called confusion — and guests with no
  hall yet were invisible in the count line. Now labelled
  (Arrived/Confirmed per hall, existing dictionary words) with the
  unassigned named (`src/components/settings/SeparateHallsSection.tsx`).
- Audited and already true: capacity is layout-derived, never a
  typed marketing number; hall edits version, events pin a snapshot;
  same-day conflicts warn, owner decides; guest sees only their own
  hall; 3D opens only on tap, hero + "my table in 3D" after a hold;
  twin confirm gates saving a photographed hall.

## Per-world forgotten detail (one minimum each)

- **Wedding:** Arabic phone-first family sheet + `+1` parties +
  unassigned-hall guests now visible. Still owed: children counted
  separately from adults for catering (`Sara 2 adults 1 child` keeps the words
  in her name and counts one seat today) — needs a data decision, not a parser guess.
- **Company:** company column becomes the group; email no longer
  pollutes it. Still owed: job title/department have no home (title
  column is ignored, not stored) — badge/place-card printing would
  want it; needs a guest field + migration, named below.
- **Conference:** first+last name sheets import whole; duplicate
  phone warns. Still owed: email is recognised but **not stored**
  (no guest email field) — conference hosts live on email; migration
  named below. No automatic sending is implied by storing it.
- **Hall owner:** RTL twin wipe fixed; capacity truth verified.
  Still owed: entrance "left/right" is physical — in Arabic the
  builder should say left/right **as the guest enters**, or the twin
  mirrors the real hall; needs Shady's eye on a real hall photo
  (already owed) before changing geometry words.
- **Occasions (birthday/graduation/family):** `+1` companion parties
  parse; headerless simple sheets unchanged. Still owed: a
  downloadable blank template — the generator is trivial, but the
  button needs one new dictionary key and both dictionaries are at
  their size cap; exact leftover below rather than a mislabelled
  button reusing the export words.

## Named leftovers (exact files, not done here)

1. **Template download button** — needs `guestTemplateDownload` (or
   similar) in `src/lib/i18n/en.ts` + `ar.ts` (at ratchet cap; a key
   must be freed or the cap raised deliberately), then a button in
   `src/components/guests/GuestImportSection.tsx` emitting a BOM CSV
   with the headers this parser now understands, in the UI language.
2. **Meal/hall columns on import** — parser recognises and ignores
   them today. Wiring needs `GuestManager.tsx` (it currently forces
   `meal: null` over parsed rows) + the guests POST route accepting
   `sectionId` per row; meal must validate against the event's meal
   options, hall against separated-halls being on.
3. **Guest email + title fields** — migration (next free number) +
   `saveGuests` + export columns + review-screen fields. Conference/
   company value; decide before building (data minimisation).
4. **Children vs adults party split** — product decision first
   (catering counts, seat counts, door counts all change meaning).
5. **Real-photo twin fidelity + phone FPS** — unchanged, owed by
   Shady's hall photo and phone; not claimable from here.
6. **Excel BOM on Shady's machine** — the export now carries the BOM;
   his owed test becomes: open one Arabic export in his Excel and
   confirm names read correctly. If they do, that leftover closes.

## Proof

Checks first: `tests/judge-worlds.test.ts` written before the fixes
(9 failed / 1 passed — the headerless reading that had to survive),
10/10 after. Targeted suite with the neighbouring pins
(parse-guest-list, parse-guest-list-v25, csv-injection, guests-v25):
40/40. Typecheck clean. The BOM pin in `tests/csv-injection.test.ts`
was strengthened, not weakened: it now asserts BOM + header + Arabic
name + no separator row, where before it asserted no BOM.
