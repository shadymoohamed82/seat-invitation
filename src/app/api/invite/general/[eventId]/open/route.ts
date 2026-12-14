import { NextRequest } from "next/server";
import { getEvent, recordGeneralLinkOpen } from "@/features/events";
import { gateAccess, gateLinkLifetime } from "@/features/access";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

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
 *
 * v2.12 (Wave 3, Worker C) — two fixes to the original wiring:
 * (1) NO client ever called this beacon, and no UI ever showed the
 * count, so it sat at 0 forever. GeneralLinkForm now fires it on
 * load, and LinksPanel shows the count next to the general link.
 * (2) Honest per-browser counting: a first-time browser gets a
 * `gl_seen_<eventId>` marker cookie (1 year, same-site); a repeat
 * open from the same browser returns the current count WITHOUT
 * incrementing. The number is therefore "opens from distinct
 * browsers" — still not unique people (one person, two browsers,
 * counts twice), and the UI copy says so: "Browsers, not people."
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ eventId: string }> },
) {
  const { eventId } = await params;
  const limited = await enforceRateLimit(req, "read", `general-open:${eventId}`);
  if (limited) return limited;
  try {
    const event = await getEvent(eventId);
    if (!event) return errorResponse("Event not found", 404);
    const accessGate = await gateAccess({ action: "guest_or_door", accountId: null, eventId });
    if (accessGate) return accessGate;
    const lifetimeGate = await gateLinkLifetime({ eventId: eventId, action: "guest_view" });
    if (lifetimeGate) return lifetimeGate;
    const marker = `gl_seen_${eventId}`;
    if (req.cookies.get(marker)) {
      // This browser already counted — report the count, add nothing.
      return json({ opens: event.generalLinkOpens });
    }
    const opens = await recordGeneralLinkOpen(eventId);
    const res = json({ opens });
    res.cookies.set(marker, "1", {
      maxAge: 365 * 24 * 60 * 60,
      path: "/",
      sameSite: "lax",
    });
    return res;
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
