import { NextRequest } from "next/server";
import { z } from "zod";
import { getEvent, isVenueLayoutLocked, updateVenueLayout, VENUE_LAYOUT_LOCKED_MESSAGE } from "@/lib/events";
import { isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";

/**
 * Custom-venue map edits (v2.3, §3.3) — the correction editor's save.
 *
 * Host-gated, and locked once the first guest books: the edit
 * endpoint checks the booking count server-side (never trust the
 * client to enforce it) and answers 403 with the plain reason
 * otherwise. The layout is validated server-side with checkLayout —
 * a failing map is refused with 400 before any row changes.
 */
const tableSpecSchema = z.object({
  label: z.string().min(1).max(16),
  kind: z.enum(["round", "long"]),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  vip: z.boolean(),
  seats: z.number().int().min(1).max(20),
});

const layoutSchema = z.object({
  layout: z.array(tableSpecSchema).min(1).max(18),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = checkRateLimit(req, "import", `venue-layout:${id}`);
  if (limited) return limited;
  if (!getEvent(id)) return errorResponse("Event not found", 404);
  if (!isHostRequest(req, id)) {
    return errorResponse(
      "This change needs the host link — open the dashboard from your host link and try again.",
      403,
    );
  }
  const body = await parseBody(req, layoutSchema);
  if (!body.ok) return body.response;
  if (isVenueLayoutLocked(id)) {
    return errorResponse(VENUE_LAYOUT_LOCKED_MESSAGE, 403);
  }
  try {
    const event = updateVenueLayout(id, body.data.layout);
    return json({ event, locked: isVenueLayoutLocked(id) });
  } catch (err) {
    if (err instanceof Error && err.message === VENUE_LAYOUT_LOCKED_MESSAGE) {
      return errorResponse(err.message, 403);
    }
    return handleError(err);
  }
}
