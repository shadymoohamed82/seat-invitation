import { NextRequest } from "next/server";
import { z } from "zod";
import { deleteEvent, getDeletedEvent, getEvent, isVenueLayoutLocked, listSeats, listTablesWithSeats, updateEventSettings, eventStats } from "@/lib/events";
import { listGuests } from "@/lib/guests";
import { getVenue } from "@/lib/venues";
import { getHostSecretHash, isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, eventDeletedResponse, handleError, json, parseBody } from "@/lib/api";
import { sweepExpiredHolds } from "@/lib/booking";
import { customQuestionsSchema, eventDateSchema, inviteTextSchema, mealOptionSchema, mealOptionsArSchema, nameSchema } from "@/lib/sanitize";

const themeSchema = z
  .object({
    bg: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    surface: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    ink: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    muted: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    gold: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    goldDeep: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    burgundy: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  })
  .nullable();

const settingsSchema = z.object({
  name: nameSchema.optional(),
  date: eventDateSchema.optional(),
  linkMode: z.enum(["private", "general"]).optional(),
  generalOpen: z.boolean().optional(),
  seatCap: z.number().int().min(0).max(1000).nullable().optional(),
  mealOptions: z.array(mealOptionSchema).min(1).max(8).optional(),
  mealOptionsAr: mealOptionsArSchema.optional(),
  customQuestions: customQuestionsSchema.optional(),
  inviteText: inviteTextSchema.nullable().optional(),
  themeOverride: themeSchema.optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const event = getEvent(id);
    if (!event) {
      // v2.4 (item 5): a host opening a dashboard link for an event
      // they already deleted hears that it was deleted (410), not a
      // bare 404 — the Dashboard renders the deleted screen from it.
      const tombstone = getDeletedEvent(id);
      if (tombstone) return eventDeletedResponse(tombstone.eventName);
      return errorResponse("Event not found", 404);
    }
    sweepExpiredHolds(id);
    const venue = getVenue(event.venueId);
    // The map itself (tables + seats) is public — the guest invitation
    // shows it. Guest names, stats and the host flag are host-only:
    // without a valid host secret they are never in the response.
    const host = isHostRequest(req, id);
    return json({
      event,
      venue,
      tables: listTablesWithSeats(id),
      seats: listSeats(id),
      stats: host ? eventStats(id) : null,
      guests: host ? listGuests(id) : [],
      host,
      layoutLocked: isVenueLayoutLocked(id),
      // Whether the event has a host link at all (harmless to reveal —
      // the gate needs it to offer "create a host link" for legacy
      // events instead of "paste your link").
      hasHostSecret: getHostSecretHash(id) !== null,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `event:${id}`);
  if (limited) return limited;
  const body = await parseBody(req, settingsSchema);
  if (!body.ok) return body.response;
  // Changing settings is a host action: no valid host secret, no change.
  if (!isHostRequest(req, id)) {
    return errorResponse(
      "This change needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    const event = updateEventSettings(id, body.data);
    return json({ event });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `event:${id}`);
  if (limited) return limited;
  // Existence first (the GET route already reveals it with a 404),
  // then the host gate: a missing event is 404, an existing event
  // without a valid secret is 403. An already-deleted event is 410 —
  // the tombstone outlives the event (v2.4, item 5).
  if (!getEvent(id)) {
    const tombstone = getDeletedEvent(id);
    if (tombstone) return eventDeletedResponse(tombstone.eventName);
    return errorResponse("Event not found", 404);
  }
  // Deleting is a host action: no valid host secret, no delete. The
  // demo event is deletable in explore mode (v2.2 — isHostRequest
  // returns true for it); the seed re-creates it when it is missing.
  if (!isHostRequest(req, id)) {
    return errorResponse(
      "Deleting an event needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  try {
    if (!deleteEvent(id)) return errorResponse("Event not found", 404);
    return json({ ok: true });
  } catch (err) {
    return handleError(err);
  }
}
