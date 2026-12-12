import { NextRequest } from "next/server";
import { z } from "@/lib/zod";
import {
  getEvent,
  publicEvent,
} from "@/features/events";
import { setEventSeating } from "@/features/seating";
import { enforceRateLimit, errorResponse, handleError, json, parseBody } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";

/**
 * The seating on/off toggle (Phase 3, M5 — Shady's locked decision 3).
 *
 * POST /api/events/[id]/seating-toggle { seating: true | false }
 *
 * Host-gated (same "manage" action as the venue change). The server
 * enforces the toggle rules — the UI can only ask:
 * - OFF while any booking exists → 409 SEATING_HAS_BOOKINGS (a hall
 *   with guests seated in it cannot silently lose its seats).
 * - ON with no hall → 409 SEATING_NEEDS_HALL (no layout to rebuild).
 * - ON rebuilds tables/seats from the venue's layout through the
 *   same path as a venue change; confirmed guests with no seats go
 *   back to INVITED so they pick a seat (named in `unseated`,
 *   ARRIVED guests keep their status).
 * - A no-op (already in the requested state) succeeds unchanged.
 */
const seatingToggleSchema = z.object({
  seating: z.boolean(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "import", `seating-toggle:${id}`);
  if (limited) return limited;
  if (!await getEvent(id)) return errorResponse("Event not found", 404);
  const auth = await authorizeEvent(req, id, "manage", { mutating: true, forbiddenMessage: "This change needs the host link — open the dashboard from your host link and try again." });
  if (!auth.ok) return auth.response;
  const body = await parseBody(req, seatingToggleSchema);
  if (!body.ok) return body.response;
  try {
    const { event, seating, changed, unseated } = await setEventSeating(
      id,
      body.data.seating,
      auth.caller.role === "deputy" ? "deputy" : "host",
    );
    return json({ event: publicEvent(event), seating, changed, unseated });
  } catch (err) {
    return handleError(err);
  }
}
