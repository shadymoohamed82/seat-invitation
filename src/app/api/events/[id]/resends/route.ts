import { NextRequest } from "next/server";
import { listLinkResends } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { isHostRequest } from "@/lib/host-auth";
import { checkRateLimit, errorResponse, handleError, json } from "@/lib/api";

/** Host-visible list of "resend my link" requests (guest-initiated, never automatic). */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await checkRateLimit(req, "read", `resends:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    if (!await isHostRequest(req, id)) {
      return errorResponse("Resend requests need the host link.", 403);
    }
    return json({ resends: await listLinkResends(id) });
  } catch (err) {
    return handleError(err);
  }
}
