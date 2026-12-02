/**
 * Venue-photo storage (v2.3) — resolves the §7 precondition.
 *
 * The old route wrote uploads to `public/venues/` on the lambda
 * filesystem: ephemeral on Vercel, not shared between instances — a
 * photo uploaded today could 404 tomorrow. Photos are first-class
 * in v2.3 (banner on the guest map), so they need storage that
 * survives: the photo is stored IN THE DATABASE as a data URL on the
 * venue row (the same TEXT column, ~270 KB base64 for a ~200 KB
 * client-resized JPEG). It works identically on local SQLite and on
 * live Neon, needs no token, no new dependency, and no extra service
 * — and the photo travels with the venue row, so Duplicate carries
 * it for free.
 *
 * Vercel Blob, checked 2026-12-02 (the decision's first choice):
 * the Hobby free tier fits this product easily — 1 GB storage,
 * 10 GB data transfer/month, 10,000 simple + 2,000 advanced
 * operations/month (a photo is one advanced op per upload; a few
 * photos a month is a rounding error), files up to 5 TB, and no
 * billing on Hobby when a limit is hit (access blocks until the
 * 30-day window resets instead). But no Blob store and no
 * BLOB_READ_WRITE_TOKEN exist on this project yet — provisioning
 * one is dashboard work (create the store, set the token env var,
 * redeploy) — so the shipped mechanism is the plan's named fallback
 * (database), not a half-wired Blob branch that could never run.
 * If Shady wants Blob later, this is the one file that changes:
 * store the bytes with a Blob `put()` and return its public URL
 * instead of a data URL; every render site already handles both.
 *
 * Cost note: Neon free tier is 1 GB storage — ~3,700 photos at
 * 270 KB each. The demo holds a handful.
 */
export function photoDataUrl(bytes: Uint8Array, mime: string): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** True for a photo stored in the database (data URL). */
export function isDataPhoto(photo: string | null | undefined): boolean {
  return !!photo && photo.startsWith("data:image/");
}

/** True for a legacy file photo under /public/venues/. */
export function isLocalFilePhoto(photo: string | null | undefined): boolean {
  return !!photo && photo.startsWith("/venues/");
}
