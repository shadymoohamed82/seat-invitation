import { NextRequest } from "next/server";
import { eventVersion, getEvent } from "@/features/events";
import { enforceRateLimit, errorResponse, handleError, json } from "@/lib/api";

/**
 * Tiny change fingerprint for an event (~30 bytes). Clients poll this
 * every 3s and only re-fetch the full dashboard/invite payload when the
 * version changes — the full payload (~50 KB) no longer crosses the wire
 * on every tick. See eventVersion() in src/features/events/live/fingerprints.ts.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const limited = await enforceRateLimit(req, "read", `version:${id}`);
  if (limited) return limited;
  try {
    const event = await getEvent(id);
    if (!event) return errorResponse("Event not found", 404);
    return json({ version: await eventVersion(id) });
  } catch (err) {
    return handleError(err);
  }
}
