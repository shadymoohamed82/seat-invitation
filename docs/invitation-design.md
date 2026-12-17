# InvitationDesign document, revisions, renderer (S3)

Status: pure core landed 2026-12-17 (`src/lib/invitation-design.ts`),
persistence steps 1–2 landed 2026-12-17 (migration 048 + store +
API, tests `tests/invitation-design-persistence.test.ts`). Studio
wiring (3) and the guest renderer switch (4) are the named next
slice, in that order — guests keep reading the film exactly as
today until step 4, so nothing here changes a live invitation.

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
   `agent-direction` only. Duplicating an event does not yet copy
   design history (the film copy stands; the copy starts with no
   revisions).

## Named remainder (next slice, in order)

3. **Studio wiring** for existing events: load head revision, edit via
   `docToStudioFields`, save as a new human revision; three-directions
   panel previews real renders (with the couple's names) and confirms
   by hash. Screens imagined before code; Waheed named per screen
   (emotion before features, measured 60-30-10, one distinct element
   + one next step, choice diet of three, calm real imagery);
   screenshots EN/AR × 390/1280 × light/dark read before done.
4. **Guest renderer switch**: ceremony feed reads the head revision
   through `renderInvitationDesign`, falling back to today's film when
   no revision exists (existing events keep working untouched). No
   ghost sections; guests never see price, lock or internal copy.

Until step 4 lands, guests keep reading the film exactly as today.
