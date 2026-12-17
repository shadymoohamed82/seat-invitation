# Photo storage — R2 decision (hardening slice C, 2026-12-16)

Status: adapter config-gated since the activation round
2026-12-17 — complete R2 config engages it (flag unset or `1`);
explicit `PHOTO_OBJECT_STORAGE=off` holds staged credentials
inert. With any config missing, uploads store data URLs exactly
as before. No credentials exist yet: creating the bucket
(payment method on file) is Shady's decision, and that act is
now the only flip. Pre-flip blockers below still apply to that
decision (first live round-trip especially).

## What we store today

Venue photos, hall photos, wedding-film photos and organizer logos
live **in the database** as base64 data URLs (~270 KB stored for a
~200 KB JPEG, +33% base64 tax). They share Neon's free project
storage with all product data, ride along in every logical backup,
and are bounded by `src/lib/storage-quota.ts` (25 MiB/account,
6 MiB/event, operator alerts at 700/900 MiB). Venue photos are
already served cacheably via `GET /api/venues/[id]/photo?v=<hash>`
(immutable), so guest payloads no longer carry the bytes — the cost
today is database space, backup size and Neon egress on cache
misses, not guest bandwidth.

## Economics (checked 2026-12-16; prices change — re-verify before flipping)

| Option | Free tier | Egress | Ops | Paid overage | Verdict |
|---|---|---|---|---|---|
| **Current: Neon DB data URLs** | 1 GB/project total (raised from 0.5 GB 2026-10-02), 5 GB egress/project/mo, 100 CU-h | counts vs 5 GB; compute suspends past limits | n/a | storage $0.35/GB-mo, egress $0.09–0.10/GB after 500 GB (paid) | Works, zero vendors; photos compete with product data for 1 GB ≈ 3,700 venue photos *if the DB were otherwise empty* |
| **Cloudflare R2** | **10 GB-mo** Standard, **1M Class A** (writes) + **10M Class B** (reads)/mo | **free, always** | deletes free | $0.015/GB-mo rising to $0.0185/GB-mo on 2027-01-01 (existing pay-as-you-go subs move 2027-03-15; pricing page already tables $0.0185 — re-checked 2026-12-17, see `docs/cloudflare-decision.md`), $4.50/M writes, $0.36/M reads | **Winner**: ~10x storage, egress never bills, S3 API = no lock-in. Caveat: enabling R2 needs a payment method on the Cloudflare account even inside the free tier |
| Vercel Blob | 1 GB, 10 GB transfer, 10k simple + 2k advanced ops/mo (Hobby) | 10 GB then blocked 30 days on Hobby | put = advanced | $0.023/GB-mo, $5/M advanced (Pro) | Same storage as today, hard-pause failure mode, Hobby is non-commercial — no |
| Backblaze B2 | 10 GB | free to 3x average stored, then $0.01/GB | Class A/B/C free | $6.95/TB-mo (~$0.007/GB) | Runner-up, no card for free tier; egress cap bites exactly when an invitation goes viral (small stored, huge served). Same SigV4 adapter could target it |
| Supabase Storage | 1 GB, 5 GB + 5 GB cached egress | $0.09/GB uncached (paid) | — | Pro $25/mo floor | A second backend platform for 1 GB — no |

Sources (accessed 2026-12-16): Cloudflare R2 pricing docs
(developers.cloudflare.com/r2/pricing, updated 2026-10-01; calculator
rates as of 2026-12-08); Neon pricing FAQ (neon.com, Dec 2026 table:
1 GB/project, 5 GB egress, $0.35/GB-mo); Vercel Blob pricing as
summarised from Vercel docs Dec 2026 (1 GB / 10 GB / 10k / 2k, Hobby
30-day block); Backblaze B2 + Supabase figures from provider pricing
pages via comparisons checked 2026-11-30 / 2026-12-13.

Worked scale: 1,000 events × 1 venue photo (200 KB) = 200 MB.
In Neon that is 270 MB of the 1 GB shared budget (27% before any
product data); in R2 it is 2% of the free tier and egress is free
however many guests open the invitation. At 10,000 events R2 is
2 GB (still free); Neon free is long exhausted and paid storage
alone is ~$0.95/mo at $0.35/GB for the photo bytes — small money,
but the free-tier cliff (suspended compute) is the real risk, and
R2 removes photos from that cliff entirely.

## What shipped (flag off)

- `src/lib/object-storage.ts` — zero-dependency SigV4 S3 adapter:
  config only when `PHOTO_OBJECT_STORAGE=1` + `R2_ENDPOINT`
  (`https://<account>.r2.cloudflarestorage.com` only — SSRF guard),
  `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` are all
  present and well-formed. Content-addressed keys
  `photos/<sha256>.<ext>`; column value `r2:<key>`.
- Venue photo POST tries the adapter first; **any failure falls back
  to today's data URL** — an R2 outage cannot lose an upload.
  GET proxies object bytes under the same immutable cache headers,
  so CSP, `next/image` config and guest URLs are unchanged and the
  bucket stays private (no public r2.dev domain).
- Tests: `tests/hard-c-object-storage.test.ts` (config gating,
  SSRF refusal, signing determinism, fallback, oversize refusal).

## Maturity slice C — code-side blockers closed (flag still OFF)

- **Quota:** stored ref is now `r2:<key>#<10-digit byte count>`;
  `storage-quota.ts` sums real object bytes for account/event caps
  and the over-cap overview (portable substr/LENGTH/CAST, no
  migration). Bare legacy refs charge the 2 MiB cap — sums never
  undercount. Replacing credits data:/r2: alike. The operator
  Neon-total alert stays data:-only (r2 bytes don't consume the
  DB budget) — that surface is the metrics slice's to label.
- **Backup/restore:** the dump carries a `photoObjects` manifest
  (sorted keys, known bytes, unknown-byte count) inside its
  checksum; pre-C files verify as before. Restore notes name the
  bucket dependency; `missingPhotoObjects(manifest, listing)` is
  the drill check. Bytes are NOT in the backup — R2 (or a mirror)
  is part of the backup set once the flag flips.
- **Orphan cleanup:** `sweepPhotoObjectOrphans` (operator-run,
  dry-run supported, never scheduled) lists the bucket, keeps
  referenced + younger-than-7-days + undated objects, deletes the
  rest; disabled or a failed listing deletes nothing.
- **Erasure:** candidates collected pre-transaction, deleted
  post-commit only if globally unreferenced (shared venue keeps
  its photo); flag-off/failed deletes are reported pending in
  counts + result, with the sweep as backstop.
- Tests: `tests/maturity-c-r2-lifecycle.test.ts` (mock S3 store).
  Still NOT proven: any live bucket round-trip (LIST signing
  included), hall/film/logo pilot extension.

## Pre-flip blockers (do not flip until these land)

1. Shady creates the Cloudflare account/bucket — payment method on
   file is required even for the free tier; set a billing alert.
   Bucket stays private; create a scoped API token (Object Read &
   Write, this bucket only) and put the four env vars in Vercel.
2. ~~Quota accounting for `r2:` rows~~ — done (slice C above).
3. ~~Backup/erasure/orphan semantics~~ — done in code (slice C);
   the drill must still run `missingPhotoObjects` against the
   real bucket once one exists.
4. Pilot scope is venue photos only; hall photos, wedding film and
   logos still store data URLs and need the same treatment (their
   render paths inline the data URL, so each needs a serving route
   or signed-URL design first).
5. Re-verify the pricing table above on flip day, and prove one
   live PUT/GET/LIST/DELETE round-trip before real uploads.
