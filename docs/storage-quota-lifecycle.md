# Storage quota guard (L5) + lifecycle audit D2–D9

Staged 2026-12-15, not live. Flags OFF unchanged; nothing is sent
automatically; no paid service. Tests:
`tests/lifecycle-ops-l5-d2-d9.test.ts` (19).

## L5 — storage quota guard

Photos live in the database as data URLs, so unbounded photo
writes are unbounded growth of the shared free-tier database
(1 GB). Per-upload caps already existed; the SUM was unbounded.

- `src/lib/storage-quota.ts` — per-event cap (default 6 MiB:
  venue photo + wedding film) and per-account cap (default
  25 MiB: distinct venue photos + distinct hall photos + wedding
  films + organizer logo — the same four sources the operator
  overview totals). Env-tunable: `STORAGE_QUOTA_ACCOUNT_BYTES`,
  `STORAGE_QUOTA_EVENT_BYTES`.
- Enforced on host writes only: venue photo POST, hall
  create/update photo, wedding-film PUT. Refusal is the named
  `STORAGE_QUOTA_EXCEEDED` 413 with calm EN/AR copy
  (`errStorageQuota*`, error-ui + new-event photo action). No
  price/upgrade wording — caps are safety rails while pricing is
  undecided.
- Replacing credits the bytes replaced; a host already over a
  cap can always shrink, never grow. Unowned legacy events are
  bounded per-event; the account cap applies once owned.
- Guests/door: reads untouched, existing photos keep serving.
- Operator overview: `storage.quota` (caps, thresholds,
  accounts-over-cap count, largest account bytes — aggregate
  only, no ids) + `storage.alert` (`ok`/`warn` ≥700 MiB /
  `critical` ≥900 MiB of platform total; env
  `STORAGE_ALERT_BYTES` / `STORAGE_CRITICAL_BYTES`), rendered on
  `/operator` with EN/AR copy.
- Known residue: replaced hall photos stay stored
  (content-addressed, possibly shared); orphan reclamation is
  erasure's job today — a GC sweep is a named deferral below.

## Audit verdicts

| # | Item | Verdict |
|---|------|---------|
| D2 | Venue snapshot | Sound, pinned by test. Events pin hall + setup version; tables/seats are the event's own snapshot; venue row is copy-on-write for photo and layout edits; creation dedupe reuses only byte-identical snapshots. Hall photo is not versioned, but creation copies it into the event's venue row, so pinned events never change when the hall photo does. |
| D3 | RSVP deadline | Exists as numbers deadline (host-set freeze) + replies-close day-after (link-lifetime, flag OFF). Added `validateNumbersDeadline` (deadline after the event refused) as the tested rule; wiring into the settings write path is the settings slice's. |
| D4 | Retention / self-delete | Deferred — decision, not code. Erasure is request → operator review → execute; retention windows (passes/audit/backups) are undecided in `docs/account-data-erasure.md`. Owner: Shady (windows) then coordinator. No silent auto-delete built. |
| D5 | Team residue | Fixed: expired unaccepted workspace invites (with bound emails) purge opportunistically on invite creation; revoke scrubs the bound email immediately. Flag-gated like the feature. Accepted invites stay as provenance. |
| D6 | Rolling demo dates | Fixed: `rolling-sample-date.ts` rolls occasion sample moments and the demo dinner by whole years (45-day lead); gallery label + countdown share the rolled instant; demo seed/reset use it. One-line adoption in `OccasionSampleCeremony` (`rollingWorldSampleAt`) belongs to the invite slice. |
| D7 | Photo cache | Fixed a real bug: venue/hall photo GET served `immutable` for ANY URL, so a bare or stale-`?v=` URL cached replaced bytes forever. Immutable now only for the exact version URL; others revalidate (ETag unchanged). |
| D8 | Support contact | Rule built, surface deferred: `support-contact.ts` reads `NEXT_PUBLIC_SUPPORT_EMAIL` / `NEXT_PUBLIC_SUPPORT_WHATSAPP`, absent/malformed renders nothing, no invented address. Owner: Shady sets the env values; settings/help slice renders it where copy says "ask us". |
| D9 | Re-date helper | Rule built: `shiftDeadlineForRedate` keeps the deadline's lead time when the event moves. Wiring beside `gateRedate` in the settings route is the settings slice's. |

## Deferrals (owner / reason)

- D3/D9 wiring + D8 rendering — settings slice (file ownership;
  rules are tested leaves ready to adopt).
- D6 ceremony one-liner — guest-invite slice (file ownership).
- D4 retention windows + self-delete policy — Shady decision
  first; building auto-delete without it would be guessing.
- Hall-photo orphan GC — coordinator; needs a reference sweep
  design (shared hashes across accounts) before any delete.
- Logo write quota — counted in usage; per-write enforcement
  deferred because the logo already has a small hard cap and
  profile writes are settings-owned.
