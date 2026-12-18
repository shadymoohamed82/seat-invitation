# Retention policy — we do not retain guests'/clients' data

Privacy slice B (base head `7ed60ea`). Shady's rule: guests' and
clients' data is not kept beyond its purpose. This file is the
policy; `src/features/account-data/retention.ts` holds the same
windows as code constants (`RETENTION_WINDOWS_DAYS`) plus the
per-table erasure disposition (`ERASURE_COVERAGE`, test-enforced
against the backup table inventory — a new table without a
disposition fails the suite). **No auto-delete job flips on the
back of this policy**: windows past due are purged by an
operator-run process until a scheduled purge is separately
designed, approved and proven. Account erasure itself is the
operator queue in `docs/account-data-erasure.md` and applies the
"at erasure" column immediately.

Windows are operator policy defaults, not legal advice. The
accounting/audit windows need Shady's (and ideally an
accountant's) confirmation before being quoted to a client as a
legal retention period.

## Windows

| Data | Window | Why |
|---|---|---|
| Removed-guest undo snapshot (`deleted_guests`: name, phone, token, entry code) | 30 days, then purge | Undo is a same-week host action; after that it is retained guest PII with no purpose. Deleted immediately at account erasure. |
| Deleted-event tombstone (normal delete path: event name + guest invite tokens) | 90 days, then purge | Old links answer "deleted" honestly for a season. Account erasure anonymises the name and drops tokens immediately. |
| Agent task input/result payloads | Deleted at erasure; terminal tasks 90 days | Payloads may quote guest/event names. |
| Automation outbox payloads + run history; rules | Deleted at erasure; history 90 days | Ids/counts only by catalog, still client-linked. |
| AI telemetry (`ai_requests`) | Event rows deleted at erasure; rest 90 days | Metadata + scope hash, no prompt text. |
| Agent/automation audit, support-grant trail | 365 days, anonymised at erasure | Proof of what the platform/operator did, with tenant/actor/reason scrubbed. |
| Audit log | 730 days, detail + account link scrubbed at erasure | The trail is the record; its personal detail is not. |
| Accounting: event passes + access audit | 730 days, note/reason/before-after scrubbed at erasure | Amounts/dates/status for refund and money disputes. |
| Erasure request trail | 730 days | Counts + operator reasons prove the erasure happened. |
| Rate-limit counters | Self-pruning by window | Hashed scope keys only. |
| Growth/analytics | No person-level rows exist | Vercel pageviews only, URL-redacted to route templates + UTM buckets (`docs/growth-measurement.md`); no first-touch persistence, no cookie/storage, guest/door routes carry no attribution. Nothing to erase per person because nothing per person is stored. |
| Backups | **Target ceiling 35 days — not yet enforced** | See honesty note below. |

## Backups — the honest exception

Erasure reaches a backup only when that backup rotates out; it
is never instant. Today backups are operator-held files on a
manual cadence (weekly once paying events exist, before schema
deploys; `docs/backup-drill.md`) plus Neon's free 6-hour
instant-restore window. **There is no automated rotation or
deletion proof**, so the 35-day ceiling above is a target, not a
fact, and client-facing copy must say so (the erasure preview
now does). Closing this needs the storage/backup slice to:
(1) name where backup files live and their maximum age,
(2) delete/rotate files older than the ceiling as a checked
step (e.g. `db:backup-check --max-age-hours` in the cadence),
(3) record the rotation so an erasure can be answered with a
date. Until then, promising total erasure inside 35 days would
be a lie. A restore from a pre-erasure backup would also revive
erased data — restore procedure must re-run pending erasures
before cutover (named gap for the backup slice).

## Guest-level deletion — checked, gaps named

- Host removing one guest (`removeGuest`) is an **undoable
  removal, not erasure**: the full snapshot (name, phone, token,
  entry code, meal, note) is kept in `deleted_guests` so Undo
  can restore the link, and today it is kept **indefinitely**.
  The 30-day window above is the decided ceiling; the purge
  itself (and a "delete permanently, no undo" host action) is
  not built — owner: guests slice, since this slice owns only
  `account-data`. Account erasure now deletes these tombstones
  for owned events immediately.
- There is **no guest self-service deletion**: a guest who asks
  to be forgotten goes through their host (remove + purge once
  built) or the operator. A guest-facing "delete my data" path
  needs identity proofing design (the invite token is a bearer
  credential) — named, not improvised here.
- Deleting a whole event (normal path) keeps the event name and
  every guest token in tombstones indefinitely today; the
  90-day window + purge is the same named gap. Account erasure
  anonymises/drops both immediately.

## What erasure execution now covers (slice B audit)

Found surviving before this slice, now deleted/scrubbed in the
same transaction (proof: `tests/account-data-retention-erasure.test.ts`
seeds a secret across all of these and scans every table after):

- `deleted_guests` snapshots for owned events.
- `agent_tasks` + `agent_approvals` (tenant or owned-event
  scope); `agent_audit_log` anonymised (tenant/actor → `erased`,
  detail scrubbed — a constant, never a linkable hash).
- `automation_rules`/`automation_outbox`/`automation_runs`/
  `automation_inbox`; `automation_audit_log` anonymised the
  same way. Webhook endpoints/deliveries (050) deleted by
  tenant (deliveries also by occasion); `webhook_audit_log`
  anonymised the same way — no URL or body hash survives.
- `event_client_labels` (already covered; verified per event
  and per owner).
- Activation codes/requests at account scope (per-event rows
  already went); pass notes scrubbed, money row retained.
- Support grants: reasons scrubbed, live grants revoked.
- Access audit: before/after/reason scrubbed for the erased
  account and its events (the erasure trail rows themselves
  carry counts + operator reason — operators must never put
  client PII in a reason).
- Workspace invites bound to the erased email (in other
  people's workspaces); workspace audit actor/target anonymised.
- Venue photos as `r2:` objects: orphaned refs (no surviving
  venue row points at the content-addressed key) are DELETEd
  from the bucket after the transaction commits; failures are
  counted in the execution result (`photoObjectsFailed`), never
  silently reported deleted. Shared-catalogue photos and refs
  another venue still uses are kept. The storage adapter has no
  DELETE verb yet, so the signer lives in
  `src/features/account-data/erasure-photos.ts` until the
  storage slice grows one; R2 is flag-off today, so no live
  objects exist to orphan yet — this closes the pre-flip
  erasure blocker named in `docs/object-storage-r2.md` for the
  venue-photo surface (hall/film/logo photos are data URLs and
  die with their rows).

Already covered before slice B and re-verified: guests,
bookings/check-ins (explicit + cascade), seats, halls/setups/
versions/photos, templates, organizer profile + logo, wedding
film, invitation design revisions (048: deleted with the event;
a team author's actor id anonymised on surviving events),
identity overrides, catering/print, sessions/identities/
passkeys/verifications, AI create keys, custom venues.

## Not done / owners

- Purge job for past-window rows (tombstones, terminal agent
  tasks, automation history, AI telemetry, aged audit/
  accounting): operator-run until a scheduled purge is designed
  and approved — deliberately not flipped here.
- Backup rotation enforcement + restore-replays-erasure:
  storage/backup slice.
- Guest permanent-delete + guest self-service deletion design:
  guests slice.
- Export (`export.ts`) does not yet include agent/automation
  rows; erasure preview counts them. Named for the next
  account-data slice.
