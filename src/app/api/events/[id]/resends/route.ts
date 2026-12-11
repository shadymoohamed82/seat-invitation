import { NextRequest } from "next/server";
import { listLinkResends } from "@/lib/guests";
import { getEvent } from "@/lib/events";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";
import { authorizeEvent } from "@/lib/auth-middleware";

/** Host-visible list of "resend my link" requests (guest-initiated, never automatic). */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `resends:${id}`);
  if (limited) return limited;
  try {
    if (!await getEvent(id)) return errorResponse("Event not found", 404);
    const auth = await authorizeEvent(req, id, "view", { forbiddenMessage: "Resend requests need the host link." });
    if (!auth.ok) return auth.response;
    return json({ resends: await listLinkResends(id) });
  } catch (err) {
    return handleError(err);
  }
}
