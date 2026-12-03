import { NextRequest } from "next/server";
import { listEvents } from "@/lib/events";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * GET /api/checkin/events — the events a bare /checkin page offers
 * to pick from BEFORE any scan (P0-2 unscoped guard, API side).
 * Upcoming events only, with doorPinSet so the page knows whether to
 * ask for a PIN. The page — not the scan endpoint — enforces the
 * pick: a scan without an event scope is refused by the page, and
 * the scan endpoint keeps working offline exactly as before.
 */
export async function GET(req: NextRequest) {
  const limited = await checkRateLimit(req, "read", "checkin-events");
  if (limited) return limited;
  try {
    const now = Date.now();
    const events = (await listEvents())
      .filter((e) => new Date(e.date).getTime() >= now)
      .map((e) => ({
        id: e.id,
        name: e.name,
        date: e.date,
        doorPinSet: e.doorPinSet,
        guestCount: e.guestCount,
      }));
    return json({ events });
  } catch (err) {
    return handleError(err);
  }
}
