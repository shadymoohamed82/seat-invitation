# InvitationDesign document, revisions, renderer (S3)

Status: pure core landed 2026-12-17 (`src/lib/invitation-design.ts`,
tests `tests/invitation-design.test.ts`). Persistence is **not** landed
yet; this page is the contract it must implement, unchanged.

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

## Named remainder (next slice, in order)

1. **Migration** (reversible, additive): `event_design_revisions`
   (`event_id`, `revision`, `parent_hash`, `hash`, `source`,
   `actor_account_id`, `idempotency_key`, `doc_json`, `created_at`),
   unique on (`event_id`, `idempotency_key`) and (`event_id`,
   `revision`); erasure/export/retention/backup lists updated in the
   same slice. No flag flip before its operating requirements verify.
2. **API**: manage-gated `GET/POST /api/events/[id]/design` resolving
   the event inside the caller's tenant, full history passed to
   `appendDesignRevision`, audit row written with the revision.
3. **Studio wiring** for existing events: load head revision, edit via
   `docToStudioFields`, save as a new human revision; three-directions
   panel previews real renders and confirms by hash.
4. **Guest renderer switch**: ceremony feed reads the head revision
   through `renderInvitationDesign`, falling back to today's film when
   no revision exists (existing events keep working untouched).

Until step 4 lands, guests keep reading the film exactly as today —
nothing in this core changes a live invitation.
