# ADR — Guest token + entry code at rest: deterministic derivation

Date: 2026-12-21. Status: phase 1 implemented (expand + backfill);
phase 2 (contract) named below, not done. Supersedes the Transform5
security-review HIGH "guest credentials plaintext at rest" only when
phase 2 lands — until then the HIGH is narrowed, not closed.

## Context

`guests.token` / `guests.entry_code` were plaintext in the database
and every backup: a DB/backup leak was every guest link + door code.
But both are show-many-times secrets — organizer re-copies the link,
send-queue substitution, resend-my-link returns the same link, entry
card + QR re-display the code, CSV export prints it. Hash-only
storage (the sessions pattern) kills those journeys or forces
rotate-on-reshare, which kills the link already in the guest's
WhatsApp. The entry code is also only ~30 bits, so an unpeppered
fast hash of it is brute-forced offline in minutes.

## Decision (Option C)

Store nothing usable for a derived guest. With an operator pepper
outside the DB:

- token = base64url(HMAC-SHA256(pepper,
  `seat-guest-token:v1:{guestId}:{tokenVersion}`)) — same 43-char
  shape as the old random token.
- entry-code chars from HMAC-SHA256(pepper,
  `seat-entry-code:v1:{guestId}:{codeVersion}:{block}`), rejection
  sampled into the existing 31-char alphabet; the event-initials
  prefix is stored (`entry_code_prefix`, not secret) so renaming an
  event never changes a code in a guest's hand.
- Lookup columns only: `token_hash` = SHA-256(token) (256-bit token,
  fast hash safe), `entry_code_hash` = HMAC-SHA256(pepper, code)
  (the pepper makes the ~30-bit space safe offline). Unique indexes
  on both; allocation bumps the version counter past a collision
  (bounded 32 tries, then the transaction rolls back).
- Re-display recomputes (`resolveGuestCredentials` in
  `src/lib/guest-credentials.ts`, applied in `mapGuest`, CSV).
  Revoke/rotate bumps both versions and clears any legacy plaintext.
- Tombstones store hashes only: `deleted_event_invites` /
  `deleted_guests` key rows by the token lookup hash (the `token`
  column keeps its historical name until phase 2), and the removal
  snapshot carries hashes + version counters, so Undo restores the
  same link/code for a derived guest.

## Pepper operation (operator step, never set by code)

- `GUEST_TOKEN_PEPPER`: at least 32 characters, set in the
  deployment environment **before** this code deploys. It is a
  dedicated secret — never `CRON_SECRET`, never in the repo/DB/logs.
- Rotation: add `GUEST_TOKEN_PEPPER_V2` (then `_V3`…), set
  `GUEST_TOKEN_PEPPER_CURRENT=v2` to mint under the new pepper, keep
  the old pepper configured so existing guests still recompute and
  verify. `pepper_id` on each row names its minting version. Pepper
  loss = derived links/codes cannot be re-displayed or code-verified
  (token lookup by SHA-256 still opens links); recovery is
  rotate-under-a-new-pepper per guest. Back the pepper up like a
  root key, separately from DB backups.
- Production without a usable pepper fails closed for **minting**:
  guest creation / registration / walk-in / demo seed / rotation
  refuse with a named error, never a plaintext fallback. Existing
  guests are not broken (below). Explicit development/test only use
  a fixed local pepper so tests and the local demo never need env;
  an operator shell with `NODE_ENV` unset gets none (a backfill
  there cannot silently hash under the public dev value), and that
  value configured in production is rejected outright.
- Entry-code allocation and backfill clash-check under **every**
  configured pepper (lookup tries all of them): a code minted after
  rotation must never resolve to a guest hashed under an older
  pepper. Backfill collisions are counted, left unwritten, and the
  script exits non-zero — as it does when rows were skipped for
  want of a configured pepper.

## Transition (why phase 1 keeps plaintext columns)

Existing live guests hold random credentials that derivation cannot
reproduce. Dropping plaintext in the same deploy would keep their
links opening (hash lookup) but destroy organizer copy-link,
send-queue and resend-my-link re-display for every existing guest —
and if the pepper were not yet set, derived entry codes could not
verify at the door. So phase 1 is expand-only (migration 052):

- New/rotated guests: plaintext columns NULL, derived only.
- Legacy rows: plaintext retained; lookup is hash-first with a
  named plaintext-verify fallback (`getGuestByToken` /
  `getGuestByEntryCode` in `src/features/guests/guests.ts`, plus the
  invite-version poll mirror in fingerprints). A successful legacy
  verify lazy-backfills the hashes.
- `npx tsx scripts/backfill-guest-credentials.ts` backfills every
  legacy hash and reports counts (entry-code hashes need the pepper;
  skipped rows are counted, never faked unpeppered). It never clears
  plaintext.
- A restored legacy guest (removal Undo) keeps a working link/code
  by hash — removal hashes a never-backfilled legacy code into the
  snapshot, so Undo cannot lose the door code; re-display returns
  when the organizer rotates. A pre-052 snapshot restores as a
  legacy row with hashes computed.

Residual risk during phase 1, honestly: a DB/backup leak still
exposes **legacy** guests' credentials (every guest created before
this deploy who has not rotated). Derived guests are safe without
the pepper. This is a narrowing of the HIGH, not its closure.

## Operator sequence (runbook; REC-6 lane A)

Counts-only readiness makes each step provable without printing a
token, code, hash or pepper value:
`npx tsx scripts/backfill-guest-credentials.ts --check` (read-only;
exit 0 only when the phase-2 gate evidence below is complete — it
never declares the HIGH closed). The bare `GUEST_TOKEN_PEPPER` is
v1; never also set `GUEST_TOKEN_PEPPER_V1` to a different value
(the check names that conflict, and bare v1 wins in code).

1. **Pepper set** — `GUEST_TOKEN_PEPPER` (≥32 chars, dedicated,
   backed up separately from DB backups) in the deployment env.
   Impact: minting unblocks; existing legacy links/codes unchanged.
   Verify: `--check` shows `current=v1`, `devPepper=false`, no
   `unusablePepperEnv`. Stop/rollback: removing it re-blocks
   minting only; derived token links still open by hash, derived
   entry codes stop verifying — do not remove once derived guests
   exist.
2. **Backfill** — `npx tsx scripts/backfill-guest-credentials.ts`
   with the production pepper + database in env. Idempotent,
   plaintext untouched. Impact: lookups go hash-first; no link or
   code changes. Verify: exit 0 and `--check` shows
   `missingTokenHashes=0 missingEntryCodeHashes=0`. A counted
   token/entry-code collision exits non-zero: rotate the legacy
   guest (organizer revoke) and re-run — never hand-edit hashes.
3. **Soak** — leave phase 1 live through real events; re-run
   `--check` before the contract. Verify: gate READY,
   `derivedPepperMissing=0`, and note `legacyPlaintextGuests`,
   `tombstonePlaintextKeys`, `tombstoneSnapshotPlaintext` — those
   counts are what the contract removes, and the size of the
   legacy re-display decision in step 4.
4. **Legacy re-display decision (operator/Shady)** — remaining
   legacy guests either rotate-on-reshare (new link/code, old dies)
   or accept link-works-but-not-re-displayable after the contract.
   No code in this lane makes that call.
5. **Contract migration** (future package, not this lane) — null/
   drop `guests.token`/`entry_code`, rename tombstone key columns,
   scrub pre-052 tombstone plaintext, delete plaintext-verify
   fallbacks. Only after steps 1–4 are proven by `--check` counts.
6. **Backup rotation** — pre-contract backups still contain legacy
   plaintext; expire/rotate retention and treat any retained copy
   as credential-bearing until it ages out. Only after 5 + 6 is
   the HIGH closed.

## Phase 2 — contract (named, not done)

After the operator confirms (1) `GUEST_TOKEN_PEPPER` set in
production, (2) backfill counts zero missing, and (3) a decision on
legacy re-display (rotate-on-reshare for remaining legacy guests, or
accept link-works-but-not-re-displayable), a follow-up migration
nulls/drops `guests.token` / `guests.entry_code`, renames tombstone
key columns to `token_hash`, **scrubs pre-052 tombstone plaintext**
(`deleted_guests` / `deleted_event_invites` snapshots written before
this deploy), and deletes the plaintext-verify fallbacks. Only then
is the HIGH closed. Old backups still contain legacy plaintext —
rotate backup retention accordingly.

## Alternatives rejected

Hash-only show-once (breaks guest journeys above); AES-GCM
encryption at rest (preserves UX but stores recoverable secrets and
adds key-rotation re-encryption; derivation stores nothing);
hash + keep plaintext (no security gain).
