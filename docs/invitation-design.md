# InvitationDesign document, revisions, renderer (S3)

Status: pure core landed 2026-12-17 (`src/lib/invitation-design.ts`),
persistence steps 1–2 landed 2026-12-17 (migration 048 + store +
API, tests `tests/invitation-design-persistence.test.ts`), Studio
wiring step 3 landed 2026-12-17 (editor panel + directions route
+ duplicate history copy, tests
`tests/design-directions-studio.test.ts`), guest renderer switch
step 4 landed 2026-12-18 (tests
`tests/guest-renderer-switch.test.ts`).

## What exists now

- **Document** (`InvitationDesignDoc`, `v: 1`): occasion, optional agent
  pattern identity + shape + theme tokens, and the invitation film
  (photo, place, programme, sections). Event content (names, date,
  invitation text) stays on the event; the renderer joins them, so a
  design change can never rewrite the couple's words.
- **Validation is total and allowlisted**: a pattern must be one of
  `DESIGN_PATTERNS` (agent-design.ts) carrying its exact shape and
  theme. No free-form CSS, colours or pattern ids enter a document.
  Deterministic-first; no model dependency anywhere in this core.
- **Revisions** are append-only and hash-chained (sha256 over the
  document, parent hash, source and idempotency key). The same
  idempotency key with the same document replays; with different
  content it is a conflict, never a silent second write.
- **Three directions apply as a new version**: `proposeDesigns` →
  preview → `designDirectionConfirmHash(head, proposal)` → the host
  confirms that exact hash → `applyDesignDirection` appends a revision
  with source `agent-direction`. The confirm fits no other head and no
  other direction. Content the couple wrote survives untouched, and
  `docToStudioFields` keeps the result editable in the Studio.
- **Renderer** (`renderInvitationDesign`): document + event content →
  guest view, with the same no-ghost section law (`guestSections`) the
  ceremony feed uses.
- **Permissions**: `authorizeDesignWrite` — owning account, or a team
  role that may manage the event; deny by default. The caller resolves
  the role inside the event's tenant.
- **Audit**: `designAuditEvent` carries hashes and ids only, never
  names, invitation text or photos.

## Persistence (steps 1–2, landed)

1. **Migration 048** (reversible, additive, no backfill):
   `event_design_revisions` (`event_id` FK cascade, `revision`,
   `parent_hash`, `hash`, `source`, `actor_account_id` — no FK, so
   erasure anonymises a team author on a surviving event —
   `idempotency_key`, `doc_json`, `created_at`); primary key
   (`event_id`, `revision`), unique (`event_id`, `idempotency_key`)
   and (`event_id`, `hash`). Erasure (explicit delete + actor
   anonymise + preview count), export (per-event history, scrubbed),
   retention coverage and the backup list (54 tables) were updated
   in the same slice. Deploy runs `db:migrate` before the design API
   is used; before that only the new route answers 503, nothing
   existing reads the table. No flag: the route is account-gated
   and guests do not read it.
2. **Store + API** (`src/features/invitation-design/`,
   `GET/POST /api/events/[id]/design`): manage-gated read (metadata
   for every revision + the head document); append resolves the
   event inside the caller's tenant, re-checks
   `authorizeDesignWrite` in the store (a management-link, deputy
   or demo caller has no account to author a revision and is
   refused), passes the **full history** to `appendDesignRevision`,
   sanitises film photos through the wedding-film EXIF gate, charges
   each document cumulatively against the storage quota, and writes
   revision + audit row in one transaction. Concurrent appends
   racing one head retry against the new head — history never
   forks. A direction write names only a pattern id + confirm hash;
   the proposal is rebuilt server-side (`proposalForPattern`), never
   accepted from the client, and a retry after a successful apply
   replays the stored revision. Sources `example`/`restore` exist
   in the schema for later slices; the API writes `human` and
   `agent-direction` only. (Duplicating an event copies the
   design history since step 3.)

## Studio wiring (step 3, landed)

3. **Editor panel** (`DesignDirectionsPanel`, inside the existing
   invitation editor — the place hosts already edit; launch-4
   occasions only, legacy labels keep their editor untouched):
   loads the head revision, saves the current film as a human
   revision (pattern identity kept only while the film design is
   the one the direction left), and asks for three directions in
   the host's own words. Taste parsing is deterministic-first
   (`src/lib/shared/design-taste.ts`, EN + AR keywords, zero model
   cost, taste text never stored); `POST
   /api/events/[id]/design/directions` is manage-gated, writes
   nothing, needs a head (409 `NO_DESIGN_HEAD` — save version 1
   first) and answers exactly three distinct directions, each a
   card render with the couple's names and a confirm hash bound
   to that head. Applying is the existing design POST behind an
   explicit confirm naming what stays and that nothing is sent —
   never auto-publish/send/delete. A catalogue direction syncs
   its designId into the film guests already read (editor
   autosave, same link); an agent-pattern identity is saved as
   the design version and reaches guests through the step-4
   renderer switch. The editor preview wears the same identity
   (`guestDesignForEditor`), so preview is truth. The little bear sits
   beside the panel title, nameless, host-side only. A link-only
   or signed-out caller sees one plain sign-in line, never a
   broken editor. Studio publish now also saves the draft as
   design version 1 (deterministic idempotency key), and
   duplicating an event copies the whole design history
   verbatim (same chain/hashes, quota-charged, all-or-nothing
   with the film copy; skipped only while migration 048 is
   absent). Waheed named on the panel: emotion before features
   (cards are the invitation at card scale), measured 60-30-10
   from pattern tokens, names the one distinct element, choice
   diet of three, one next step at a time, photo leads only the
   photo-first direction.

## Guest renderer switch (step 4, landed)

4. **Guests open the confirmed design.** Every guest read — the
   wedding-film GET (named + one-link), ask practical rows, the
   general reply gate — resolves through `resolveGuestInvitation`
   (head revision, one row, never full history) and the pure
   merge law `guestInvitationSource`:
   - Content and switches come from the **live film row** when it
     exists: editor autosave, the film on/off switch and the
     `showInCeremony` privacy switch take effect immediately,
     even after a design version exists. A saved version never
     resurrects edited-away words or hidden content.
   - Design identity is the head pattern's theme + shape while
     the live film design is still the one that direction left
     (the panel's keepPattern law); hand-picking a different
     catalogue design drops the pattern. No pattern: the
     catalogue identity of `film.designId`, so the default
     ceremony wears the chosen look too. No designId: the house
     look, byte-for-byte.
   - No live film row: the head revision's film stands. No
     revision, migration 048 absent, or an unreadable head:
     today's film exactly — a guest invitation never breaks
     because the design store is missing.
   - Wire shape is guest-safe: `design` (theme + shape, no
     pattern id) rides the ceremony feed and the film GET,
     reaching guests only with the feed, an enabled film, or a
     manage read — a private draft (`showInCeremony=false`,
     film off) hides the design with the feed. Phase law
     unchanged: save-the-date/thank-you carry the design with
     the film, never the programme.
   - Consumption: WeddingCeremony (theme, name setting, seal
     shape, winter motif), OccasionCeremony + sections (palette
     + name setting; ritual object per occasion preserved),
     WeddingFilmSection (theme, name setting, seal, ornament).
     No ghost sections; guests never see price, lock or internal
     copy; formal wedding restraint (no mascot on the guest face).

## Named remainder

- Full layout/ritual recomposition per pattern (split-arch
  photo-first, full-bleed names, manuscript column, salon card
  as distinct compositions, not theme + name + seal on the
  existing ceremony): the shape travels end to end today and
  the surfaces dress from it; recomposing each layout is its
  own design-gated slice, judged by eyes before it ships.
- Restore/example revision sources and version history UI.
