/**
 * Photo / Vision ownership gate (ATLAS W2-05, D-OA2).
 * Check8 slice B: app-level composition (was src/lib/venue-access.ts,
 * shared) — its only callers are the two venue routes and it reads
 * the seating feature by value, so it lives with those routes and
 * imports the seating index directly instead of the venues shim (R5).
 *
 * Both routes were anonymous on the pre-slice head:
 * - POST /api/venues/vision spent the shared Gemini quota for
 *   anyone (rate limit only).
 * - POST/DELETE /api/venues/[id]/photo let anyone who knew a venue
 *   id overwrite/delete its photo. Built-in halls are SHARED rows
 *   ("grand-hall" is also the demo's venue), so one anonymous call
 *   defaced every event on that hall.
 *
 * The matrix (server-side, named 403 codes EN+AR):
 *
 * Vision — spends AI budget, so host-only (D-AI7: deputies never
 * spend it; the demo visitor never spends it either):
 * - signed-in account + CSRF (the new-event flow: no event exists
 *   yet, the host is creating one), or
 * - event context (?eventId=&host=): authorizeEvent "ai" — the
 *   owning account or the event's host secret.
 * - anonymous / demo / deputy / other-host → 403
 *   VISION_HOST_REQUIRED. (The 1-free-then-pass entitlement rule is
 *   the access lock's slice; this gate is identity + role.)
 *
 * Venue photo upload/delete — the photo belongs to an event's
 * hall, never to a shared row:
 * - Event context (?eventId=&host=): authorizeEvent "manage"
 *   (host, deputy, or owning account; demo refused) AND the event
 *   must actually sit in this venue. The write target is resolved
 *   copy-on-write: a built-in hall, or a custom hall other events
 *   also use, is cloned and only this event is repointed — other
 *   events and the demo keep the shared row byte-identical.
 * - No event context: only a signed-in account (CSRF) that owns
 *   the sole event using a custom hall. A shared/built-in hall
 *   answers 403 VENUE_PHOTO_SHARED — add the photo from the
 *   event's settings, where the clone attaches to the event.
 * - anonymous / demo / other-host → 403 VENUE_PHOTO_HOST_REQUIRED.
 *
 * GET photo stays public: it is the guest invitation's banner
 * asset (bytes sniffed + EXIF stripped at upload — photo-storage).
 */
import type { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api";
import { authorizeEvent, requireAccount } from "@/lib/auth-middleware";
import { getDb, rows, withTransaction } from "@/lib/db";
import { isDemoEvent } from "@/lib/host-auth";
import { cloneVenueRow, getVenue } from "@/features/seating";
import type { Venue } from "@/lib/types";

export type VenueGate =
  | { ok: true; venue: Venue; eventId: string | null; accountId: string | null }
  | { ok: false; response: NextResponse };

function refuse(code: "VISION_HOST_REQUIRED" | "VENUE_PHOTO_HOST_REQUIRED" | "VENUE_PHOTO_SHARED"): VenueGate {
  const message =
    code === "VISION_HOST_REQUIRED"
      ? "Photo reading needs the host — sign in, or open it from your management link, and try again."
      : code === "VENUE_PHOTO_SHARED"
        ? "This is a shared hall — add your photo from your event's settings so it belongs to your event only."
        : "This hall photo needs the host — sign in, or open it from your management link, and try again.";
  return { ok: false, response: errorResponse(message, 403, code) };
}

/** Vision gate: account (creation flow) or event host (ai action). */
export async function authorizeVision(
  req: NextRequest,
): Promise<{ ok: true } | { ok: false; response: NextResponse }> {
  const eventId = req.nextUrl.searchParams.get("eventId");
  if (eventId) {
    if (isDemoEvent(eventId)) return refuse("VISION_HOST_REQUIRED");
    const auth = await authorizeEvent(req, eventId, "ai", { mutating: true });
    return auth.ok ? { ok: true } : refuse("VISION_HOST_REQUIRED");
  }
  const auth = await requireAccount(req, { mutating: true });
  return auth.ok ? { ok: true } : refuse("VISION_HOST_REQUIRED");
}

interface VenueEventRow {
  id: string;
  owner_account_id: string | null;
}

async function eventsUsingVenue(venueId: string): Promise<VenueEventRow[]> {
  const db = await getDb();
  return rows<VenueEventRow>(
    await db
      .prepare(`SELECT id, owner_account_id FROM events WHERE venue_id = ?`)
      .all(venueId),
  );
}

/**
 * Resolve who may write this venue's photo and WHICH row the write
 * lands on (copy-on-write clone when shared). On success the
 * returned venue is the write target; when an event was repointed
 * at a clone, eventId names it and venue.id is the clone's id.
 */
export async function authorizeVenuePhotoWrite(
  req: NextRequest,
  venueId: string,
): Promise<VenueGate> {
  const venue = await getVenue(venueId);
  if (!venue) {
    return { ok: false, response: errorResponse("Venue not found", 404) };
  }
  const eventId = req.nextUrl.searchParams.get("eventId");
  const users = await eventsUsingVenue(venueId);

  if (eventId) {
    if (isDemoEvent(eventId)) return refuse("VENUE_PHOTO_HOST_REQUIRED");
    // The event must sit in this venue — a host of another event
    // gains nothing here (tenant isolation).
    if (!users.some((e) => e.id === eventId)) {
      return refuse("VENUE_PHOTO_HOST_REQUIRED");
    }
    const auth = await authorizeEvent(req, eventId, "manage", { mutating: true });
    if (!auth.ok) return refuse("VENUE_PHOTO_HOST_REQUIRED");
    const shared = !venue.isCustom || users.length > 1;
    const accountId =
      users.find((e) => e.id === eventId)?.owner_account_id ?? null;
    if (!shared) return { ok: true, venue, eventId, accountId };
    // Copy-on-write: clone + repoint only this event, atomically.
    const clone = await withTransaction(async () => {
      const cloned = await cloneVenueRow(venueId);
      const db = await getDb();
      await db
        .prepare(`UPDATE events SET venue_id = ? WHERE id = ? AND venue_id = ?`)
        .run(cloned.id, eventId, venueId);
      return cloned;
    });
    return { ok: true, venue: clone, eventId, accountId };
  }

  // No event context: the owning account of a sole-event custom
  // hall only. Shared rows are never written without an event to
  // attach the clone to.
  const auth = await requireAccount(req, { mutating: true });
  if (!auth.ok) return refuse("VENUE_PHOTO_HOST_REQUIRED");
  const soleOwned =
    venue.isCustom &&
    users.length === 1 &&
    users[0].owner_account_id === auth.account.id;
  if (!soleOwned) return refuse("VENUE_PHOTO_SHARED");
  return { ok: true, venue, eventId: null, accountId: auth.account.id };
}
