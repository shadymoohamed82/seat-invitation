import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  getEvent,
  publicEvent,
} from "@/features/events";
import {
  changeEventVenue,
  isVenueLayoutLocked,
  previewVenueLayout,
  restoreVenueLayout,
  updateVenueLayout,
} from "@/features/seating";
import { RETIRED_VENUE_IDS } from "@/features/seating";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";
import { idSchema } from "@/lib/sanitize";

/**
 * Custom-venue map edits (v2.3, §3.3) — the correction editor's save.
 *
 * Host-gated. v2.5 (A12): the map is no longer hard-locked after the
 * first booking — editing a locked map needs `confirmLocked: true`
 * (the host saw the warning), and booked guests keep their seats
 * wherever the new map still has them. Without the confirmation the
 * endpoint answers 409 with the reason, instead of a dead 403. The
 * layout is validated server-side with checkLayout — a failing map is
 * refused with 400 before any row changes.
 */
const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long", "square", "oval"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
  scale: z.number().min(0.5).max(1).optional(),
  hPct: z.number().min(5).max(50).optional(),
  orient: z.enum(["v", "h"]).optional(),
});

const releasedSchema = z.object({
  guestId: idSchema,
  guestName: z.string().max(200),
  tableLabel: z.string().min(1).max(16),
  seatLabel: z.string().min(1).max(8),
  meal: z.string().max(64).nullable(),
});
const layoutSchema = z.object({
  // v2.5 (A1): at most 30 round + 4 long = 34 tables — same bound as
  // creation. The old cap (30) would refuse a 30-round + long hall
  // on edit even though creation allowed it.
  layout: z.array(tableSpecSchema).min(1).max(34),
  confirmLocked: z.boolean().optional(),
  // Wave 4 W4-03: preview plans consequences read-only; undo
  // restores the previous layout + released bookings (verified
  // event-scoped server-side). Same route, same host gate.
  preview: z.boolean().optional(),
  undoReleased: z.array(releasedSchema).max(600).optional(),
});

const venueSchema = z.object({
  venueId: idSchema,
  confirmLocked: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `venue-layout:${id}`);
  if (limited) return limited;
  if (!await getEvent(id)) return errorResponse("Event not found", 404);
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "This change needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, layoutSchema);
  if (!body.ok) return body.response;
  if (body.data.preview) {
    try {
      const plan = await previewVenueLayout(id, body.data.layout);
      return json({ preview: true, ...plan, locked: await isVenueLayoutLocked(id) });
    } catch (err) {
      return handleError(err);
    }
  }
  if (body.data.undoReleased) {
    try {
      const { restored } = await restoreVenueLayout(
        id, body.data.layout, body.data.undoReleased,
      );
      return json({ restored, locked: await isVenueLayoutLocked(id) });
    } catch (err) {
      return handleError(err);
    }
  }
  if (await isVenueLayoutLocked(id) && !body.data.confirmLocked) {
    return errorResponse(
      "Seats are already booked — confirm the change to move the map. Booked guests keep their seats where the new map still has them.",
      409,
    );
  }
  try {
    const { event, moved, previousLayout, released } =
      await updateVenueLayout(id, body.data.layout, {
        confirmLocked: body.data.confirmLocked,
      });
    return json({
      event: publicEvent(event), moved, previousLayout, released,
      locked: await isVenueLayoutLocked(id),
    });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * Change the event's venue after creation (v2.5, A12). Same locked
 * rules as the map edit: booked guests keep their seats where the new
 * hall still has them, and the response names the guests who lost
 * theirs (they go back to INVITED and pick again from their link).
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `venue:${id}`);
  if (limited) return limited;
  if (!await getEvent(id)) return errorResponse("Event not found", 404);
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "This change needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, venueSchema);
  if (!body.ok) return body.response;
  // v2.23: the same refusal as creation — changing an event's venue
  // TO a retired hall is a new choice of that hall, not a legacy
  // event keeping its venue. Checked before the locked check: a
  // retired pick is invalid whether or not seats are booked.
  if (RETIRED_VENUE_IDS.includes(body.data.venueId)) {
    return errorResponse(
      "That hall is no longer offered — pick one of the current halls.",
      400,
      "VALIDATION_FAILED",
    );
  }
  if (await isVenueLayoutLocked(id) && !body.data.confirmLocked) {
    return errorResponse(
      "Seats are already booked — confirm the change to move the venue. Booked guests keep their seats where the new hall still has them.",
      409,
    );
  }
  try {
    const { event, moved } = await changeEventVenue(id, body.data.venueId, {
      confirmLocked: body.data.confirmLocked,
    });
    return json({ event: publicEvent(event), moved });
  } catch (err) {
    return handleError(err);
  }
}

/**
 * S-25: a GET here is a wrong-method call, not a missing route.
 * Next.js answers a missing handler with a bare 405 and an empty
 * body, which a client parsing JSON reads as a SyntaxError. Answer
 * the unified { error, code } shape instead.
 */
export async function GET() {
  return errorResponse("Method not allowed", 405, "METHOD_NOT_ALLOWED");
}
