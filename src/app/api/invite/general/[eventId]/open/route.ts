import { NextRequest } from "next/server";
import { getEvent, recordGeneralLinkOpen } from "@/lib/events";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * POST /api/invite/general/[eventId]/open — the general-link open
 * beacon (v2.7, door tool: open-count signal).
 *
 * The general-link page calls this once when it loads, so the host
 * sees how many times the spreading link was opened. It counts page
 * loads, not unique visitors — the count is a signal ("this link is
 * spreading"), not analytics, and the host payload says so. It is
 * rate-limited (read preset) so a refresh loop cannot inflate it
 * without bound, and it never blocks the page: a failure here is
 * ignored by the caller.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const { eventId } = await params;
  const limited = await checkRateLimit(req, "read", `general-open:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    const opens = await recordGeneralLinkOpen(eventId);
    return json({ opens });
  } catch (err) {
    return handleError(err);
  }
}
