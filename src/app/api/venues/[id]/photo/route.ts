import { NextRequest } from "next/server";
import fs from "node:fs/promises";
import path from "node:path";
import { getStoredVenuePhoto, getVenue, photoVersionHash, SERVABLE_PHOTO_DATA_URL, setVenuePhoto } from "@/features/seating";
import { isLocalFilePhoto, photoDataUrl, sanitizeVenuePhotoBytes } from "@/lib/photo-storage";
import { authorizeVenuePhotoWrite } from "../../venue-access";
import { enforceRateLimit, errorResponse, handleError, json, rateLimitResponse } from "@/lib/api";
import { clientIdentity, isRateLimited } from "@/lib/rate-limit";
import { readLimitedBody } from "@/lib/upload-body";
import { checkPhotoQuota } from "@/lib/storage-quota";
import { getPhotoObject, isObjectPhoto, putPhotoObject, storedPhotoBytes } from "@/lib/object-storage";
import { ERROR_CODES } from "@/lib/error-codes";

/**
 * Organizer-provided venue photo (optional — a venue works fully
 * without one; the experience is built from its layout data).
 *
 * Defence in depth: the client resizes before upload, AND the server
 * enforces its own limits — type allow-list, 2 MB cap. Stored IN THE
 * DATABASE as a data URL on the venue row (v2.3 — see
 * src/lib/photo-storage.ts): the old `public/venues/` write went to
 * the lambda filesystem, which does not persist on Vercel, so a
 * live-uploaded photo could 404 the next day. Served through
 * next/image (unoptimized for data URLs, lazy).
 *
 * Ownership (ATLAS W2-05, D-OA2): upload/delete are host-gated
 * (src/app/api/venues/venue-access.ts) — anonymous/demo/other-host callers get
 * 403 VENUE_PHOTO_HOST_REQUIRED, and a shared/built-in hall is
 * copy-on-write cloned for the caller's event so no host's photo
 * ever lands on a row other events (or the demo) read. The
 * response carries the write target's venueId. Bytes are sniffed
 * against the declared type and EXIF-stripped before storage.
 * GET stays public (guest invitation banner).
 */
const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `photo:${id}`);
  if (limited) return limited;
  try {
    const gate = await authorizeVenuePhotoWrite(req, id);
    if (!gate.ok) return gate.response;
    // Bounded read BEFORE multipart parsing: Content-Length over
    // the cap rejects without reading; a chunked/lying length is
    // cut off mid-stream. Cap = photo cap + multipart overhead.
    const body = await readLimitedBody(req, MAX_BYTES + 64 * 1024);
    if (!body.ok) {
      return errorResponse("That photo is too big (over 2 MB). Please choose a smaller one.", 413);
    }
    const form = await new Request(req.url, {
      method: "POST",
      headers: req.headers,
      body: body.bytes as unknown as BodyInit,
    }).formData().catch(() => null);
    if (!form) {
      return errorResponse("No photo was uploaded. Choose a JPG, PNG or WebP image.", 400);
    }
    const file = form.get("photo");
    if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
      return errorResponse("No photo was uploaded. Choose a JPG, PNG or WebP image.", 400);
    }
    const f = file as File;
    if (!ALLOWED.has(f.type)) {
      return errorResponse("That file is not a photo. Please upload a JPG, PNG or WebP image.", 400);
    }
    const bytes = new Uint8Array(await f.arrayBuffer());
    if (bytes.length === 0 || bytes.length > MAX_BYTES) {
      return errorResponse("That photo is too big (over 2 MB). Please choose a smaller one.", 400);
    }
    const clean = sanitizeVenuePhotoBytes(bytes, f.type);
    if (!clean) {
      return errorResponse("That file is not a photo. Please upload a JPG, PNG or WebP image.", 400);
    }
    // Storage quota guard (L5): host write only — guests keep
    // seeing the current photo either way. Replacing credits the
    // bytes already stored on this venue row.
    const dataUrl = photoDataUrl(clean, f.type);
    const stored = await getStoredVenuePhoto(gate.venue.id);
    // Object storage (slice C): flag OFF by default — putPhotoObject
    // returns null and today's data-URL path runs byte-identically.
    // When enabled, a failed PUT also falls back to the data URL, so
    // an R2 outage never loses an upload. Quota charges the bytes
    // actually stored (real length for an object, data-URL length
    // otherwise); replacing credits data:/r2: alike. A quota
    // refusal after a successful PUT leaves an unreferenced
    // object for the orphan sweep (photo-object-lifecycle.ts) —
    // deleting here could race a shared content-addressed key.
    const objectRef = await putPhotoObject(clean, f.type);
    const quota = await checkPhotoQuota({
      accountId: gate.accountId,
      eventId: gate.eventId,
      incomingBytes: objectRef ? clean.length : dataUrl.length,
      replacingBytes: storedPhotoBytes(stored) ?? 0,
    });
    if (!quota.ok) {
      return errorResponse(
        ERROR_CODES.STORAGE_QUOTA_EXCEEDED.message, 413, "STORAGE_QUOTA_EXCEEDED",
      );
    }
    const updated = await setVenuePhoto(gate.venue.id, objectRef ?? dataUrl);
    return json({ photo: updated?.photo ?? null, venueId: gate.venue.id }, 201);
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `photo:${id}`);
  if (limited) return limited;
  try {
    const gate = await authorizeVenuePhotoWrite(req, id);
    if (!gate.ok) return gate.response;
    const venue = gate.venue;
    // Object-stored photos: the object is deliberately NOT deleted
    // here — keys are content-addressed and a duplicated event may
    // share it; the reference-checked orphan sweep reclaims it
    // after its grace window (photo-object-lifecycle.ts).
    // Legacy file photos (pre-v2.3) still live under /public/venues/ —
    // remove the file. Database photos die with the column value.
    if (venue.photo && isLocalFilePhoto(venue.photo)) {
      const file = path.join(process.cwd(), "public", venue.photo.replace(/^\//, ""));
      await fs.unlink(file).catch(() => undefined);
    }
    await setVenuePhoto(venue.id, null);
    return json({ photo: null, venueId: venue.id });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-15 (S2): serve the stored photo as bytes, cacheable forever.
 *
 * The Venue a payload carries now holds this route's URL instead of
 * the ~270 kB data URL (see venuePhotoUrl), so the dashboard/invite
 * payload no longer re-downloads the photo on every version-change
 * reload — the browser fetches it once and caches it. The `v`
 * query param is the photo's version hash: a changed photo is a
 * different URL, so `immutable, max-age=31536000` can never serve a
 * stale photo. The ETag is the same hash; a matching If-None-Match
 * answers 304. Asset rate limit (SaaS-eng slice): this was
 * unlimited as a cached public asset — true for the versioned
 * URL, but a cache-bypass (random query string) forced a DB
 * read + ~270 kB base64 decode per hit, unbounded. The `asset`
 * preset (600/min/IP, memory-first, no DB lookup) bounds origin
 * abuse while a venue NAT of guests stays far under it.
 *
 * This replaces the S-25 bare-405 GET: the route now HAS a GET, so
 * it leaves the api-405-json list (that test's photo entry is
 * removed with this change).
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await isRateLimited(`asset:venue-photo:${clientIdentity(req)}`, "asset");
  if (limited.limited) return rateLimitResponse(limited.retryAfterSeconds);
  try {
    const venue = await getVenue(id);
    if (!venue) return errorResponse("Venue not found", 404);
    const stored = await getStoredVenuePhoto(id);
    if (!stored) return errorResponse("Venue not found", 404);
    const version = photoVersionHash(stored);
    const etag = `"${version}"`;
    // D7: immutable is earned only by the exact version URL
    // (?v=<hash>). A bare or stale-v URL must revalidate, or a
    // replaced photo would be cached forever under the wrong URL.
    const versioned = req.nextUrl.searchParams.get("v") === version;
    const headers = {
      "Cache-Control": versioned
        ? "public, max-age=31536000, immutable"
        : "public, max-age=300, must-revalidate",
      ETag: etag,
      // Stored bytes are sniffed at upload; nosniff is the second
      // lock so a browser never re-interprets them as HTML.
      "X-Content-Type-Options": "nosniff",
    };
    if (req.headers.get("if-none-match") === etag) {
      return new Response(null, { status: 304, headers });
    }
    if (isObjectPhoto(stored)) {
      // Object-stored photo: proxy the bytes under the same cache
      // headers; bucket stays private, CSP/guest URL unchanged.
      const obj = await getPhotoObject(stored);
      if (!obj) return errorResponse("Venue not found", 404);
      return new Response(obj.bytes as unknown as BodyInit, {
        headers: { ...headers, "Content-Type": obj.mime },
      });
    }
    if (stored.startsWith("data:")) {
      // One gate, shared with venuePhotoUrl (src/lib/venues.ts):
      // only a servable image data URL is ever served — anything
      // else (wrong mime, empty payload) is a 404, never a 500 and
      // never bytes with a lying Content-Type.
      const match = SERVABLE_PHOTO_DATA_URL.exec(stored);
      if (!match) return errorResponse("Venue not found", 404);
      const bytes = Buffer.from(match[2], "base64");
      return new Response(bytes as unknown as BodyInit, {
        headers: { ...headers, "Content-Type": match[1] },
      });
    }
    if (isLocalFilePhoto(stored)) {
      const file = path.join(process.cwd(), "public", stored.replace(/^\//, ""));
      const bytes = await fs.readFile(file).catch(() => null);
      if (!bytes) return errorResponse("Venue not found", 404);
      const type = stored.endsWith(".png")
        ? "image/png"
        : stored.endsWith(".webp")
          ? "image/webp"
          : "image/jpeg";
      return new Response(bytes as unknown as BodyInit, {
        headers: { ...headers, "Content-Type": type },
      });
    }
    return errorResponse("Venue not found", 404);
  } catch (err) {
    return handleError(err);
  }
}
